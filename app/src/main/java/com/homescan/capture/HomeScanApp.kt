package com.homescan.capture

import android.app.Application
import com.homescan.capture.data.JobRepository
import com.homescan.capture.data.SettingsStore

/** Application entry point. Holds the app-wide singletons (no DI framework for the MVP). */
class HomeScanApp : Application() {

    lateinit var repository: JobRepository
        private set

    lateinit var settings: SettingsStore
        private set

    override fun onCreate() {
        super.onCreate()
        repository = JobRepository(this)
        settings = SettingsStore(this)
    }
}
