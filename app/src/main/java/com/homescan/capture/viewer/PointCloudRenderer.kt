package com.homescan.capture.viewer

import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.cos
import kotlin.math.sin

/**
 * Draws a coloured point cloud with an orbit camera: drag to rotate, pinch to zoom
 * (zoom far enough and the camera moves inside the room). Rotates slowly by itself until touched.
 */
class PointCloudRenderer : GLSurfaceView.Renderer {

    @Volatile private var cloud: PointCloud? = null
    @Volatile private var yaw = 0.6f
    @Volatile private var pitch = 0.5f
    @Volatile private var distance = 4f
    @Volatile private var autoRotate = true

    private var program = 0
    private var positionAttrib = 0
    private var colorAttrib = 0
    private var mvpUniform = 0
    private var scaleUniform = 0
    private var width = 1
    private var height = 1
    private val view = FloatArray(16)
    private val proj = FloatArray(16)
    private val mvp = FloatArray(16)

    fun setCloud(c: PointCloud) {
        distance = c.radius * 1.8f
        cloud = c
    }

    /** Drag in pixels and pinch zoom factor from the touch layer. */
    fun onGesture(dx: Float, dy: Float, zoom: Float) {
        autoRotate = false
        yaw -= dx * 0.006f
        pitch = (pitch + dy * 0.006f).coerceIn(-1.45f, 1.45f)
        val c = cloud
        val maxD = (c?.radius ?: 5f) * 4f
        distance = (distance / zoom).coerceIn(0.2f, maxD)
    }

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0.07f, 0.08f, 0.10f, 1f)
        val vs = compile(GLES20.GL_VERTEX_SHADER, VERTEX)
        val fs = compile(GLES20.GL_FRAGMENT_SHADER, FRAGMENT)
        program = GLES20.glCreateProgram().also {
            GLES20.glAttachShader(it, vs)
            GLES20.glAttachShader(it, fs)
            GLES20.glLinkProgram(it)
        }
        positionAttrib = GLES20.glGetAttribLocation(program, "a_Position")
        colorAttrib = GLES20.glGetAttribLocation(program, "a_Color")
        mvpUniform = GLES20.glGetUniformLocation(program, "u_Mvp")
        scaleUniform = GLES20.glGetUniformLocation(program, "u_PointScale")
    }

    override fun onSurfaceChanged(gl: GL10?, w: Int, h: Int) {
        width = maxOf(1, w)
        height = maxOf(1, h)
        GLES20.glViewport(0, 0, width, height)
    }

    override fun onDrawFrame(gl: GL10?) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        val c = cloud ?: return
        if (c.count == 0) return
        if (autoRotate) yaw += 0.006f

        val cp = cos(pitch)
        val eyeX = c.centerX + distance * cp * sin(yaw)
        val eyeY = c.centerY + distance * sin(pitch)
        val eyeZ = c.centerZ + distance * cp * cos(yaw)
        Matrix.setLookAtM(view, 0, eyeX, eyeY, eyeZ, c.centerX, c.centerY, c.centerZ, 0f, 1f, 0f)
        Matrix.perspectiveM(proj, 0, 60f, width.toFloat() / height, 0.05f, 100f)
        Matrix.multiplyMM(mvp, 0, proj, 0, view, 0)

        GLES20.glEnable(GLES20.GL_DEPTH_TEST)
        GLES20.glUseProgram(program)
        GLES20.glUniformMatrix4fv(mvpUniform, 1, false, mvp, 0)
        GLES20.glUniform1f(scaleUniform, POINT_SIZE_M * proj[5] * height / 2f)
        c.positions.position(0)
        c.colors.position(0)
        GLES20.glVertexAttribPointer(positionAttrib, 3, GLES20.GL_FLOAT, false, 0, c.positions)
        GLES20.glVertexAttribPointer(colorAttrib, 3, GLES20.GL_UNSIGNED_BYTE, true, 0, c.colors)
        GLES20.glEnableVertexAttribArray(positionAttrib)
        GLES20.glEnableVertexAttribArray(colorAttrib)
        GLES20.glDrawArrays(GLES20.GL_POINTS, 0, c.count)
        GLES20.glDisableVertexAttribArray(positionAttrib)
        GLES20.glDisableVertexAttribArray(colorAttrib)
    }

    private fun compile(type: Int, source: String): Int {
        val shader = GLES20.glCreateShader(type)
        GLES20.glShaderSource(shader, source)
        GLES20.glCompileShader(shader)
        return shader
    }

    private companion object {
        /** Drawn size of one point in metres; a little larger than the 7 cm cells so surfaces look closed. */
        const val POINT_SIZE_M = 0.10f

        const val VERTEX = """
            uniform mat4 u_Mvp;
            uniform float u_PointScale;
            attribute vec3 a_Position;
            attribute vec3 a_Color;
            varying vec3 v_Color;
            void main() {
                gl_Position = u_Mvp * vec4(a_Position, 1.0);
                gl_PointSize = clamp(u_PointScale / max(gl_Position.w, 0.05), 2.0, 200.0);
                v_Color = a_Color;
            }
        """

        const val FRAGMENT = """
            precision mediump float;
            varying vec3 v_Color;
            void main() {
                gl_FragColor = vec4(v_Color, 1.0);
            }
        """
    }
}
