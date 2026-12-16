package com.homescan.capture.ar

import android.opengl.GLES20
import android.opengl.Matrix
import com.google.ar.core.Camera
import com.google.ar.core.Frame
import com.google.ar.core.Plane
import com.google.ar.core.Point
import com.google.ar.core.exceptions.NotYetAvailableException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer

/**
 * Shows captured surfaces as a green heat map in the live preview, so the agent can see what has
 * been recorded properly and what is still missing.
 *
 * The world is divided into 7 cm cells. Each sighting of a cell in a good frame (tracking,
 * steady, sharp, bright enough) adds heat; after [FULL_OBSERVATIONS] sightings the cell is fully
 * covered. Frames taken while moving too fast add nothing, so areas swept too quickly stay clear.
 *
 * Drawing is a real heat map: every cell is drawn as a soft blob into a low-resolution offscreen
 * texture with additive blending, and that texture is laid over the camera image through a
 * yellow-to-green colour ramp. Neighbouring cells merge into one smooth wash instead of dots.
 *
 * Surface points come from the ARCore Depth API when the phone supports it; otherwise from plane
 * hit tests and tracked feature points. GL thread only.
 */
class CoveragePainter {

    /** cell key -> index into the vertex and counter arrays. */
    private val cells = HashMap<Long, Int>()
    /** x, y, z, heat (0..1) per cell. */
    private val vertices: FloatBuffer =
        ByteBuffer.allocateDirect(MAX_POINTS * 4 * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
    private val counts = ByteArray(MAX_POINTS)
    /** Camera colour of each cell (r, g, b), sampled when the cell is first seen. */
    private val colors = ByteArray(MAX_POINTS * 3)

    // Camera image of the frame being processed, used to colour new cells.
    private var image: android.media.Image? = null
    private val camFromWorld = FloatArray(16)
    private var ifx = 0f
    private var ify = 0f
    private var icx = 0f
    private var icy = 0f
    private val lastFrame = IntArray(MAX_POINTS)
    private var cellCount = 0

    /** Cells that reached full coverage. */
    var paintedCells: Int = 0
        private set

    /** Rough fully covered surface area in square metres. */
    val paintedAreaM2: Float get() = paintedCells * CELL * CELL

    // Pass 1: heat blobs into an offscreen texture.
    private var blobProgram = 0
    private var blobPosition = 0
    private var blobHeat = 0
    private var blobViewProj = 0
    private var blobScale = 0
    // Pass 2: colour ramp over the camera image.
    private var rampProgram = 0
    private var rampPosition = 0
    private var rampTexture = 0
    private val quad: FloatBuffer = ByteBuffer.allocateDirect(8 * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
        .apply { put(floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f)); position(0) }

    private var fbo = 0
    private var heatTexture = 0
    private var heatWidth = 0
    private var heatHeight = 0
    private var fboReady = false

    private var frameIndex = 0
    private val poseMatrix = FloatArray(16)
    private val view = FloatArray(16)
    private val proj = FloatArray(16)
    private val viewProj = FloatArray(16)

    fun createOnGlThread() {
        blobProgram = link(BLOB_VERTEX, BLOB_FRAGMENT)
        blobPosition = GLES20.glGetAttribLocation(blobProgram, "a_Position")
        blobHeat = GLES20.glGetAttribLocation(blobProgram, "a_Heat")
        blobViewProj = GLES20.glGetUniformLocation(blobProgram, "u_ViewProj")
        blobScale = GLES20.glGetUniformLocation(blobProgram, "u_PointScale")
        rampProgram = link(RAMP_VERTEX, RAMP_FRAGMENT)
        rampPosition = GLES20.glGetAttribLocation(rampProgram, "a_Position")
        rampTexture = GLES20.glGetUniformLocation(rampProgram, "u_Heat")
        fbo = 0
        heatTexture = 0
        fboReady = false
    }

    /** (Re)creates the quarter-resolution heat texture. Call from onSurfaceChanged. */
    fun onSurfaceChanged(width: Int, height: Int) {
        heatWidth = maxOf(1, width / 4)
        heatHeight = maxOf(1, height / 4)
        val ids = IntArray(1)
        if (heatTexture == 0) {
            GLES20.glGenTextures(1, ids, 0)
            heatTexture = ids[0]
        }
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, heatTexture)
        GLES20.glTexImage2D(
            GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, heatWidth, heatHeight, 0,
            GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null,
        )
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        if (fbo == 0) {
            GLES20.glGenFramebuffers(1, ids, 0)
            fbo = ids[0]
        }
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
        GLES20.glFramebufferTexture2D(
            GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, heatTexture, 0,
        )
        fboReady = GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER) == GLES20.GL_FRAMEBUFFER_COMPLETE
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
    }

    fun reset() {
        cells.clear()
        cellCount = 0
        paintedCells = 0
        frameIndex = 0
    }

    /**
     * Feed one good frame. [depthSupported] selects the surface source.
     * [viewWidth]/[viewHeight] are the GL viewport size in pixels (used for hit tests).
     */
    fun update(frame: Frame, depthSupported: Boolean, viewWidth: Int, viewHeight: Int) {
        frameIndex++
        val hits = !depthSupported && frameIndex % 4 == 0
        val features = !depthSupported && frameIndex % 3 == 0
        val depth = depthSupported && frameIndex % 2 == 0
        if (!hits && !features && !depth) return
        beginColorSampling(frame)
        try {
            if (depth) updateFromDepth(frame)
            if (hits) updateFromHitTests(frame, viewWidth, viewHeight)
            if (features) updateFromFeaturePoints(frame)
        } finally {
            image?.close()
            image = null
        }
    }

    private fun beginColorSampling(frame: Frame) {
        image = try {
            frame.acquireCameraImage()
        } catch (_: Exception) {
            null
        }
        val img = image ?: return
        val intr = frame.camera.imageIntrinsics
        val dims = intr.imageDimensions
        val sx = img.width.toFloat() / dims[0]
        val sy = img.height.toFloat() / dims[1]
        ifx = intr.focalLength[0] * sx
        ify = intr.focalLength[1] * sy
        icx = intr.principalPoint[0] * sx
        icy = intr.principalPoint[1] * sy
        frame.camera.pose.inverse().toMatrix(camFromWorld, 0)
    }

    /** Projects a world point into the camera image and stores its colour for cell [i]. */
    private fun sampleColor(i: Int, x: Float, y: Float, z: Float) {
        var r = 150
        var g = 150
        var b = 150
        val img = image
        if (img != null) {
            val m = camFromWorld
            val xc = m[0] * x + m[4] * y + m[8] * z + m[12]
            val yc = m[1] * x + m[5] * y + m[9] * z + m[13]
            val zc = m[2] * x + m[6] * y + m[10] * z + m[14]
            if (zc < -0.05f) {
                val d = -zc
                val u = (ifx * xc / d + icx).toInt()
                val v = (icy - ify * yc / d).toInt()
                if (u >= 0 && v >= 0 && u < img.width && v < img.height) {
                    val planes = img.planes
                    val yi = v * planes[0].rowStride + u * planes[0].pixelStride
                    val ci = (v / 2) * planes[1].rowStride + (u / 2) * planes[1].pixelStride
                    val yb = planes[0].buffer
                    val ub = planes[1].buffer
                    val vb = planes[2].buffer
                    if (yi < yb.limit() && ci < ub.limit() && ci < vb.limit()) {
                        val yy = yb.get(yi).toInt() and 0xFF
                        val uu = (ub.get(ci).toInt() and 0xFF) - 128
                        val vv = (vb.get(ci).toInt() and 0xFF) - 128
                        r = (yy + 1.402f * vv).toInt().coerceIn(0, 255)
                        g = (yy - 0.344f * uu - 0.714f * vv).toInt().coerceIn(0, 255)
                        b = (yy + 1.772f * uu).toInt().coerceIn(0, 255)
                    }
                }
            }
        }
        colors[i * 3] = r.toByte()
        colors[i * 3 + 1] = g.toByte()
        colors[i * 3 + 2] = b.toByte()
    }

    private fun updateFromDepth(frame: Frame) {
        val image = try {
            frame.acquireDepthImage16Bits()
        } catch (_: NotYetAvailableException) {
            return
        }
        image.use { img ->
            val w = img.width
            val h = img.height
            val plane = img.planes[0]
            val buf = plane.buffer.duplicate().order(ByteOrder.LITTLE_ENDIAN)
            val rowStride = plane.rowStride
            val pixelStride = plane.pixelStride

            val camera = frame.camera
            val intr = camera.textureIntrinsics
            val dims = intr.imageDimensions
            val fx = intr.focalLength[0] * w / dims[0]
            val fy = intr.focalLength[1] * h / dims[1]
            val cx = intr.principalPoint[0] * w / dims[0]
            val cy = intr.principalPoint[1] * h / dims[1]
            camera.pose.toMatrix(poseMatrix, 0)
            val m = poseMatrix

            val stepX = maxOf(1, w / 40)
            val stepY = maxOf(1, h / 30)
            // Shift the sampling grid a little every frame so gaps fill in.
            var y = (frameIndex % stepY)
            while (y < h) {
                var x = (frameIndex % stepX)
                while (x < w) {
                    val mm = buf.getShort(y * rowStride + x * pixelStride).toInt() and 0xFFFF
                    val d = mm / 1000f
                    if (d in MIN_RANGE..MAX_RANGE) {
                        // Sensor-frame camera space: +X right, +Y up, camera looks down -Z.
                        val xc = d * (x - cx) / fx
                        val yc = d * (cy - y) / fy
                        val zc = -d
                        observe(
                            m[0] * xc + m[4] * yc + m[8] * zc + m[12],
                            m[1] * xc + m[5] * yc + m[9] * zc + m[13],
                            m[2] * xc + m[6] * yc + m[10] * zc + m[14],
                        )
                    }
                    x += stepX
                }
                y += stepY
            }
        }
    }

    private fun updateFromHitTests(frame: Frame, viewWidth: Int, viewHeight: Int) {
        if (viewWidth == 0 || viewHeight == 0) return
        val cols = 6
        val rows = 9
        val jitterX = ((frameIndex / 4) % 3) / 3f
        val jitterY = ((frameIndex / 4) % 2) / 2f
        for (r in 0 until rows) {
            for (c in 0 until cols) {
                val px = (c + 0.2f + 0.6f * jitterX) / cols * viewWidth
                val py = (r + 0.2f + 0.6f * jitterY) / rows * viewHeight
                val hit = frame.hitTest(px, py).firstOrNull { h ->
                    val t = h.trackable
                    (t is Plane && t.isPoseInPolygon(h.hitPose)) || t is Point
                } ?: continue
                if (hit.distance in MIN_RANGE..MAX_RANGE) {
                    val p = hit.hitPose
                    observe(p.tx(), p.ty(), p.tz())
                }
            }
        }
    }

    private fun updateFromFeaturePoints(frame: Frame) {
        val pose = frame.camera.pose
        val cxw = pose.tx()
        val cyw = pose.ty()
        val czw = pose.tz()
        frame.acquirePointCloud().use { cloud ->
            val pts = cloud.points
            val n = pts.remaining() / 4
            for (i in 0 until n) {
                val x = pts.get(i * 4)
                val y = pts.get(i * 4 + 1)
                val z = pts.get(i * 4 + 2)
                if (pts.get(i * 4 + 3) < 0.3f) continue
                val dx = x - cxw
                val dy = y - cyw
                val dz = z - czw
                val d2 = dx * dx + dy * dy + dz * dz
                if (d2 in (MIN_RANGE * MIN_RANGE)..(MAX_RANGE * MAX_RANGE)) observe(x, y, z)
            }
        }
    }

    /** Count one sighting of the cell containing this world point; heat grows with each good frame. */
    private fun observe(x: Float, y: Float, z: Float) {
        val ix = Math.floor((x / CELL).toDouble()).toLong()
        val iy = Math.floor((y / CELL).toDouble()).toLong()
        val iz = Math.floor((z / CELL).toDouble()).toLong()
        val key = ((ix and 0x1FFFFF) shl 42) or ((iy and 0x1FFFFF) shl 21) or (iz and 0x1FFFFF)
        val existing = cells[key]
        if (existing == null) {
            if (cellCount >= MAX_POINTS) return
            val i = cellCount++
            vertices.put(i * 4, (ix + 0.5f) * CELL)
            vertices.put(i * 4 + 1, (iy + 0.5f) * CELL)
            vertices.put(i * 4 + 2, (iz + 0.5f) * CELL)
            vertices.put(i * 4 + 3, 1f / FULL_OBSERVATIONS)
            counts[i] = 1
            lastFrame[i] = frameIndex
            cells[key] = i
            sampleColor(i, x, y, z)
            return
        }
        if (lastFrame[existing] == frameIndex || counts[existing] >= FULL_OBSERVATIONS) return
        val c = counts[existing] + 1
        counts[existing] = c.toByte()
        lastFrame[existing] = frameIndex
        vertices.put(existing * 4 + 3, c.toFloat() / FULL_OBSERVATIONS)
        if (c >= FULL_OBSERVATIONS) paintedCells++
    }

    /**
     * Saves the fully covered cells as a coloured binary PLY point cloud: a rough 3D model of the room
     * built on the phone (ARCore world frame, metres). The backend can use it as a preview and to
     * check which parts of the room were covered.
     */
    fun writePly(file: java.io.File) {
        val n = paintedCells
        val header = "ply\nformat binary_little_endian 1.0\n" +
            "comment HomeScan coverage map, cell size ${CELL} m\n" +
            "element vertex $n\nproperty float x\nproperty float y\nproperty float z\n" +
            "property uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n"
        val body = ByteBuffer.allocate(n * 15).order(ByteOrder.LITTLE_ENDIAN)
        for (i in 0 until cellCount) {
            if (counts[i] < FULL_OBSERVATIONS) continue
            body.putFloat(vertices.get(i * 4)).putFloat(vertices.get(i * 4 + 1)).putFloat(vertices.get(i * 4 + 2))
            body.put(colors, i * 3, 3)
        }
        file.outputStream().buffered().use { out ->
            out.write(header.toByteArray(Charsets.US_ASCII))
            out.write(body.array(), 0, body.position())
        }
    }

    fun draw(camera: Camera, viewportWidth: Int, viewportHeight: Int) {
        if (cellCount == 0 || !fboReady) return
        camera.getViewMatrix(view, 0)
        camera.getProjectionMatrix(proj, 0, 0.05f, 30f)
        Matrix.multiplyMM(viewProj, 0, proj, 0, view, 0)

        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
        GLES20.glEnable(GLES20.GL_BLEND)

        // Pass 1: add up heat blobs in the offscreen texture.
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
        GLES20.glViewport(0, 0, heatWidth, heatHeight)
        GLES20.glClearColor(0f, 0f, 0f, 0f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
        GLES20.glBlendFunc(GLES20.GL_ONE, GLES20.GL_ONE)
        GLES20.glUseProgram(blobProgram)
        GLES20.glUniformMatrix4fv(blobViewProj, 1, false, viewProj, 0)
        // Pixel size of one blob at 1 m: world size x vertical focal length in heat-texture pixels.
        GLES20.glUniform1f(blobScale, BLOB_SIZE * proj[5] * heatHeight / 2f)
        vertices.position(0)
        GLES20.glVertexAttribPointer(blobPosition, 3, GLES20.GL_FLOAT, false, 16, vertices)
        vertices.position(3)
        GLES20.glVertexAttribPointer(blobHeat, 1, GLES20.GL_FLOAT, false, 16, vertices)
        vertices.position(0)
        GLES20.glEnableVertexAttribArray(blobPosition)
        GLES20.glEnableVertexAttribArray(blobHeat)
        GLES20.glDrawArrays(GLES20.GL_POINTS, 0, cellCount)
        GLES20.glDisableVertexAttribArray(blobPosition)
        GLES20.glDisableVertexAttribArray(blobHeat)

        // Pass 2: lay the heat over the camera image through the colour ramp.
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0)
        GLES20.glViewport(0, 0, viewportWidth, viewportHeight)
        GLES20.glClearColor(0f, 0f, 0f, 1f)
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)
        GLES20.glUseProgram(rampProgram)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, heatTexture)
        GLES20.glUniform1i(rampTexture, 0)
        quad.position(0)
        GLES20.glVertexAttribPointer(rampPosition, 2, GLES20.GL_FLOAT, false, 0, quad)
        GLES20.glEnableVertexAttribArray(rampPosition)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
        GLES20.glDisableVertexAttribArray(rampPosition)

        GLES20.glDisable(GLES20.GL_BLEND)
        GLES20.glEnable(GLES20.GL_DEPTH_TEST)
    }

    private fun link(vertex: String, fragment: String): Int {
        val program = GLES20.glCreateProgram()
        GLES20.glAttachShader(program, compile(GLES20.GL_VERTEX_SHADER, vertex))
        GLES20.glAttachShader(program, compile(GLES20.GL_FRAGMENT_SHADER, fragment))
        GLES20.glLinkProgram(program)
        val status = IntArray(1)
        GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, status, 0)
        check(status[0] == GLES20.GL_TRUE) { "Program link failed: ${GLES20.glGetProgramInfoLog(program)}" }
        return program
    }

    private fun compile(type: Int, source: String): Int {
        val shader = GLES20.glCreateShader(type)
        GLES20.glShaderSource(shader, source)
        GLES20.glCompileShader(shader)
        val status = IntArray(1)
        GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, status, 0)
        check(status[0] == GLES20.GL_TRUE) { "Shader compile failed: ${GLES20.glGetShaderInfoLog(shader)}" }
        return shader
    }

    companion object {
        /** Cell edge length in metres. */
        const val CELL = 0.07f
        /** Sightings in separate good frames before a cell counts as fully covered. */
        const val FULL_OBSERVATIONS = 3
        const val MIN_RANGE = 0.3f
        const val MAX_RANGE = 5.0f
        const val MAX_POINTS = 120_000
        /** Blob diameter in metres; three cells wide so neighbours merge into a smooth wash. */
        private const val BLOB_SIZE = 0.22f

        private const val BLOB_VERTEX = """
            uniform mat4 u_ViewProj;
            uniform float u_PointScale;
            attribute vec3 a_Position;
            attribute float a_Heat;
            varying float v_Heat;
            void main() {
                gl_Position = u_ViewProj * vec4(a_Position, 1.0);
                gl_PointSize = clamp(u_PointScale / max(gl_Position.w, 0.05), 2.0, 96.0);
                v_Heat = a_Heat;
            }
        """

        private const val BLOB_FRAGMENT = """
            precision mediump float;
            varying float v_Heat;
            void main() {
                vec2 c = gl_PointCoord - vec2(0.5);
                float g = exp(-dot(c, c) * 14.0) * v_Heat * 0.45;
                gl_FragColor = vec4(g, g, g, g);
            }
        """

        private const val RAMP_VERTEX = """
            attribute vec2 a_Position;
            varying vec2 v_Uv;
            void main() {
                gl_Position = vec4(a_Position, 0.0, 1.0);
                v_Uv = a_Position * 0.5 + 0.5;
            }
        """

        // Light heat (seen once or twice, or the edge of a covered area) is yellow-green and faint;
        // full heat is solid green.
        private const val RAMP_FRAGMENT = """
            precision mediump float;
            uniform sampler2D u_Heat;
            varying vec2 v_Uv;
            void main() {
                float h = clamp(texture2D(u_Heat, v_Uv).r, 0.0, 1.0);
                vec3 partial = vec3(0.80, 0.90, 0.20);
                vec3 full = vec3(0.05, 0.85, 0.30);
                vec3 color = mix(partial, full, smoothstep(0.35, 0.85, h));
                float alpha = 0.55 * smoothstep(0.04, 0.55, h);
                gl_FragColor = vec4(color, alpha);
            }
        """
    }
}
