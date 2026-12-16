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
 * "Paints" captured surfaces green in the live preview so the agent can see what has been
 * recorded properly and what is still missing.
 *
 * The world is divided into 10 cm cells. A cell turns green once it has been seen in
 * [MIN_OBSERVATIONS] different good frames (tracking, steady, sharp, bright enough). Frames taken
 * while moving too fast add nothing, so areas swept too quickly stay unpainted.
 *
 * Surface points come from the ARCore Depth API when the phone supports it; otherwise from plane
 * hit tests and tracked feature points. GL thread only.
 */
class CoveragePainter {

    /** cell key -> (last frame counted shl 8) or observation count; DONE once painted. */
    private val cells = HashMap<Long, Long>()
    private val vertices: FloatBuffer =
        ByteBuffer.allocateDirect(MAX_POINTS * 3 * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()

    var paintedCells: Int = 0
        private set

    /** Rough painted surface area in square metres. */
    val paintedAreaM2: Float get() = paintedCells * CELL * CELL

    private var program = 0
    private var positionAttrib = 0
    private var mvpUniform = 0
    private var scaleUniform = 0

    private var frameIndex = 0L
    private val poseMatrix = FloatArray(16)
    private val view = FloatArray(16)
    private val proj = FloatArray(16)
    private val viewProj = FloatArray(16)

    fun createOnGlThread() {
        val vs = compile(GLES20.GL_VERTEX_SHADER, VERTEX_SHADER)
        val fs = compile(GLES20.GL_FRAGMENT_SHADER, FRAGMENT_SHADER)
        program = GLES20.glCreateProgram().also {
            GLES20.glAttachShader(it, vs)
            GLES20.glAttachShader(it, fs)
            GLES20.glLinkProgram(it)
        }
        positionAttrib = GLES20.glGetAttribLocation(program, "a_Position")
        mvpUniform = GLES20.glGetUniformLocation(program, "u_ViewProj")
        scaleUniform = GLES20.glGetUniformLocation(program, "u_PointScale")
    }

    fun reset() {
        cells.clear()
        paintedCells = 0
        frameIndex = 0
    }

    /**
     * Feed one good frame. [depthSupported] selects the surface source.
     * [viewWidth]/[viewHeight] are the GL viewport size in pixels (used for hit tests).
     */
    fun update(frame: Frame, depthSupported: Boolean, viewWidth: Int, viewHeight: Int) {
        frameIndex++
        if (paintedCells >= MAX_POINTS) return
        if (depthSupported) {
            if (frameIndex % 2 == 0L) updateFromDepth(frame)
        } else {
            if (frameIndex % 4 == 0L) updateFromHitTests(frame, viewWidth, viewHeight)
            if (frameIndex % 3 == 0L) updateFromFeaturePoints(frame)
        }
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
            var y = (frameIndex % stepY).toInt()
            while (y < h) {
                var x = (frameIndex % stepX).toInt()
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

    /** Count one sighting of the cell containing this world point; paint it when seen enough. */
    private fun observe(x: Float, y: Float, z: Float) {
        val ix = Math.floor((x / CELL).toDouble()).toLong()
        val iy = Math.floor((y / CELL).toDouble()).toLong()
        val iz = Math.floor((z / CELL).toDouble()).toLong()
        val key = ((ix and 0x1FFFFF) shl 42) or ((iy and 0x1FFFFF) shl 21) or (iz and 0x1FFFFF)
        val state = cells[key] ?: 0L
        if (state == DONE) return
        if (state shr 8 == frameIndex) return // already counted in this frame
        val count = (state and 0xFF) + 1
        if (count >= MIN_OBSERVATIONS) {
            if (paintedCells >= MAX_POINTS) return
            val base = paintedCells * 3
            vertices.put(base, (ix + 0.5f) * CELL)
            vertices.put(base + 1, (iy + 0.5f) * CELL)
            vertices.put(base + 2, (iz + 0.5f) * CELL)
            paintedCells++
            cells[key] = DONE
        } else {
            cells[key] = (frameIndex shl 8) or count
        }
    }

    /**
     * Saves the painted cells as a binary PLY point cloud: a rough 3D model of the room built on
     * the phone (ARCore world frame, metres). The backend can use it as a preview and to check
     * which parts of the room were covered.
     */
    fun writePly(file: java.io.File) {
        val n = paintedCells
        val header = "ply\nformat binary_little_endian 1.0\n" +
            "comment HomeScan coverage map, cell size ${CELL} m\n" +
            "element vertex $n\nproperty float x\nproperty float y\nproperty float z\nend_header\n"
        val body = ByteBuffer.allocate(n * 12).order(ByteOrder.LITTLE_ENDIAN)
        for (i in 0 until n * 3) body.putFloat(vertices.get(i))
        file.outputStream().buffered().use { out ->
            out.write(header.toByteArray(Charsets.US_ASCII))
            out.write(body.array())
        }
    }

    fun draw(camera: Camera, viewportHeight: Int) {
        if (paintedCells == 0) return
        camera.getViewMatrix(view, 0)
        camera.getProjectionMatrix(proj, 0, 0.05f, 30f)
        Matrix.multiplyMM(viewProj, 0, proj, 0, view, 0)

        GLES20.glUseProgram(program)
        GLES20.glDisable(GLES20.GL_DEPTH_TEST)
        GLES20.glEnable(GLES20.GL_BLEND)
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)
        GLES20.glUniformMatrix4fv(mvpUniform, 1, false, viewProj, 0)
        // Pixel size of one splash at 1 m: world size × vertical focal length in pixels.
        GLES20.glUniform1f(scaleUniform, SPLASH_SIZE * proj[5] * viewportHeight / 2f)
        vertices.position(0)
        GLES20.glVertexAttribPointer(positionAttrib, 3, GLES20.GL_FLOAT, false, 0, vertices)
        GLES20.glEnableVertexAttribArray(positionAttrib)
        GLES20.glDrawArrays(GLES20.GL_POINTS, 0, paintedCells)
        GLES20.glDisableVertexAttribArray(positionAttrib)
        GLES20.glDisable(GLES20.GL_BLEND)
        GLES20.glEnable(GLES20.GL_DEPTH_TEST)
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
        const val CELL = 0.10f
        /** Sightings in separate good frames before a cell turns green. */
        const val MIN_OBSERVATIONS = 3
        const val MIN_RANGE = 0.3f
        const val MAX_RANGE = 5.0f
        const val MAX_POINTS = 60_000
        private const val DONE = Long.MAX_VALUE
        /** Splash diameter in metres; larger than a cell so neighbours blend together. */
        private const val SPLASH_SIZE = 0.16f

        private const val VERTEX_SHADER = """
            uniform mat4 u_ViewProj;
            uniform float u_PointScale;
            attribute vec3 a_Position;
            void main() {
                gl_Position = u_ViewProj * vec4(a_Position, 1.0);
                gl_PointSize = clamp(u_PointScale / max(gl_Position.w, 0.05), 3.0, 128.0);
            }
        """

        private const val FRAGMENT_SHADER = """
            precision mediump float;
            void main() {
                float d = length(gl_PointCoord - vec2(0.5));
                if (d > 0.5) discard;
                float alpha = 0.45 * smoothstep(0.5, 0.25, d);
                gl_FragColor = vec4(0.10, 0.90, 0.35, alpha);
            }
        """
    }
}
