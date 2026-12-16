package com.homescan.capture.data

import android.content.Context
import androidx.core.content.edit
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class Settings(
    val agentName: String = "",
    /** When false (default), uploads wait for Wi-Fi or another unmetered network. */
    val allowMobileData: Boolean = false,
)

class SettingsStore(context: Context) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    private val _settings = MutableStateFlow(
        Settings(
            agentName = prefs.getString(KEY_AGENT, "") ?: "",
            allowMobileData = prefs.getBoolean(KEY_MOBILE_DATA, false),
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

    private companion object {
        const val KEY_AGENT = "agent_name"
        const val KEY_MOBILE_DATA = "allow_mobile_data"
    }
}
