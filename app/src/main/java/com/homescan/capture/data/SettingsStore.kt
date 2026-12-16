package com.homescan.capture.data

import android.content.Context
import androidx.core.content.edit
import com.homescan.capture.BuildConfig
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class Settings(
    val agentName: String = "",
    /** When false (default), uploads wait for Wi-Fi or another unmetered network. */
    val allowMobileData: Boolean = false,
    /** Server base URL, e.g. http://192.168.1.9:8000. Defaults to the build's API_BASE_URL. */
    val serverUrl: String = BuildConfig.API_BASE_URL,
)

class SettingsStore(context: Context) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    private val _settings = MutableStateFlow(
        Settings(
            agentName = prefs.getString(KEY_AGENT, "") ?: "",
            allowMobileData = prefs.getBoolean(KEY_MOBILE_DATA, false),
            serverUrl = prefs.getString(KEY_SERVER, null)?.takeIf { it.isNotBlank() } ?: BuildConfig.API_BASE_URL,
        )
    )
    val settings: StateFlow<Settings> = _settings.asStateFlow()

    fun setAgentName(name: String) {
        prefs.edit { putString(KEY_AGENT, name) }
        _settings.value = _settings.value.copy(agentName = name)
    }

    fun setAllowMobileData(allow: Boolean) {
        prefs.edit { putBoolean(KEY_MOBILE_DATA, allow) }
        _settings.value = _settings.value.copy(allowMobileData = allow)
    }

    fun setServerUrl(url: String) {
        prefs.edit { putString(KEY_SERVER, url) }
        _settings.value = _settings.value.copy(serverUrl = url)
    }

    private companion object {
        const val KEY_SERVER = "server_url"
        const val KEY_AGENT = "agent_name"
        const val KEY_MOBILE_DATA = "allow_mobile_data"
    }
}
