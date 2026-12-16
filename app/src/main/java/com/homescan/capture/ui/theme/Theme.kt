package com.homescan.capture.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val Blue = Color(0xFF1E6FD9)
private val Green = Color(0xFF1B8A4B)
private val Amber = Color(0xFFB7791F)
private val Red = Color(0xFFC53030)

object StatusColors {
    val good = Green
    val warning = Amber
    val bad = Red
}

private val LightColors = lightColorScheme(
    primary = Blue,
    secondary = Green,
    error = Red,
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFF8AB4F8),
    secondary = Color(0xFF81C995),
    error = Color(0xFFF28B82),
)

@Composable
fun HomeScanTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (isSystemInDarkTheme()) DarkColors else LightColors,
        content = content,
    )
}
