package com.homescan.capture

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.homescan.capture.ui.AppNav
import com.homescan.capture.ui.theme.HomeScanTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val app = application as HomeScanApp
        setContent {
            HomeScanTheme {
                AppNav(repository = app.repository, settings = app.settings)
            }
        }
    }
}
