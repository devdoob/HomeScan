package com.homescan.capture.ui

import androidx.compose.runtime.Composable
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.homescan.capture.data.JobRepository
import com.homescan.capture.data.SettingsStore

private object Routes {
    const val JOBS = "jobs"
    const val SETTINGS = "settings"
    const val JOB = "job/{jobId}"
    const val CAPTURE = "capture/{jobId}/{roomId}"

    fun job(jobId: String) = "job/$jobId"
    fun capture(jobId: String, roomId: String) = "capture/$jobId/$roomId"
}

@Composable
fun AppNav(repository: JobRepository, settings: SettingsStore) {
    val nav = rememberNavController()

    NavHost(navController = nav, startDestination = Routes.JOBS) {
        composable(Routes.JOBS) {
            JobsScreen(
                repository = repository,
                onOpenJob = { nav.navigate(Routes.job(it)) },
                onOpenSettings = { nav.navigate(Routes.SETTINGS) },
            )
        }
        composable(Routes.SETTINGS) {
            SettingsScreen(settings = settings, onBack = { nav.popBackStack() })
        }
        composable(
            Routes.JOB,
            arguments = listOf(navArgument("jobId") { type = NavType.StringType }),
        ) { entry ->
            val jobId = entry.arguments?.getString("jobId").orEmpty()
            JobDetailScreen(
                jobId = jobId,
                repository = repository,
                settings = settings,
                onBack = { nav.popBackStack() },
                onCaptureRoom = { roomId -> nav.navigate(Routes.capture(jobId, roomId)) },
            )
        }
        composable(
            Routes.CAPTURE,
            arguments = listOf(
                navArgument("jobId") { type = NavType.StringType },
                navArgument("roomId") { type = NavType.StringType },
            ),
        ) { entry ->
            CaptureScreen(
                jobId = entry.arguments?.getString("jobId").orEmpty(),
                roomId = entry.arguments?.getString("roomId").orEmpty(),
                repository = repository,
                onDone = { nav.popBackStack() },
            )
        }
    }
}
