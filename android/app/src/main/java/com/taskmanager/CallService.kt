package com.taskmanager

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.util.concurrent.Future

/** Reads call logs and performs HTTPS uploads without a React Native runtime. */
class CallService : JobService() {
    private val jobs = mutableMapOf<Int, Pair<JobParameters, Future<*>>>()
    private val handler = Handler(Looper.getMainLooper())

    override fun onStartJob(params: JobParameters): Boolean {
        Log.i("NativeCallSync", "Native background job started")
        val work = NativeCallSync.executor.submit {
            var retry = false
            try {
                NativeCallSync.sync(applicationContext)
            } catch (error: InterruptedException) {
                Thread.currentThread().interrupt()
            } catch (error: Exception) {
                retry = true
                Log.w("NativeCallSync", "Upload failed: ${error.javaClass.simpleName}: ${error.message}")
            } finally {
                handler.post {
                    if (jobs[params.jobId]?.first === params) {
                        jobs.remove(params.jobId)
                        jobFinished(params, retry)
                    }
                }
            }
        }
        jobs.put(params.jobId, params to work)?.second?.cancel(true)
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        jobs.remove(params.jobId)?.second?.cancel(true)
        return true
    }

    override fun onDestroy() {
        jobs.values.forEach { it.second.cancel(true) }
        jobs.clear()
        super.onDestroy()
    }

    companion object {
        private const val CALL_JOB = 4101
        private const val PERIODIC_JOB = 4102

        @Synchronized
        @JvmStatic fun schedule(context: Context) {
            val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
            if (scheduler.getPendingJob(CALL_JOB) != null) return
            val job = JobInfo.Builder(CALL_JOB, ComponentName(context, CallService::class.java))
                .setMinimumLatency(10000L)
                .setBackoffCriteria(30000L, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                .build()
            Log.i("NativeCallSync", "Schedule result=${scheduler.schedule(job)}")
        }

        @Synchronized
        fun schedulePeriodic(context: Context) {
            val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
            if (scheduler.getPendingJob(PERIODIC_JOB) != null) return
            val job = JobInfo.Builder(PERIODIC_JOB, ComponentName(context, CallService::class.java))
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .build()
            Log.i("NativeCallSync", "Periodic schedule result=${scheduler.schedule(job)}")
        }
    }
}
