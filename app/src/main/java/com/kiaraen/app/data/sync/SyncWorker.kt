package com.kiaraen.app.data.sync

import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.kiaraen.app.KiaraApplication
import java.util.concurrent.TimeUnit

/**
 * WorkManager wrapper around SyncEngine.
 *   * network-constrained + exponential backoff (30s → 1h)
 *   * unique work names → no duplicate concurrent syncs
 *   * survives process death: WorkManager re-enqueues failed pushes
 */
class SyncWorker(appContext: Context, params: WorkerParameters) :
    CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        var pull = inputData.getBoolean(KEY_PULL, false)
        return try {
            // building the container touches Room/DataStore/Supabase → inside try
            val engine = (applicationContext as? KiaraApplication)?.container?.syncEngine
                ?: return Result.failure()
            /* KEEP coalescing (see enqueueOneShot) drops requests made while
               this work is enqueued/running, so a pass must not lose what
               arrived during it:
                 - an ENQUEUED pass reads pending rows when it runs, so
                   writes before it starts are included;
                 - writes DURING a pass (after its push queries) and an
                   account change during it (login pull dropped by KEEP)
                   are caught by re-checking after the pass and looping.
               A dropped pull=true is otherwise safe: syncAll pulls whenever
               the push succeeds, and on push failure Result.retry() reruns
               until it does. */
            repeat(MAX_PASSES) {
                val userBefore = engine.currentSyncUserId()
                if (!engine.syncAll(pullOnStart = pull)) return Result.retry()
                val userAfter = engine.currentSyncUserId()
                if (userAfter == userBefore && !engine.hasPendingSync(userAfter)) {
                    return Result.success()
                }
                // account changed mid-pass → next pass must pull for it
                pull = pull || userAfter != userBefore
            }
            // Still arriving after MAX_PASSES: retry (backoff) rather than
            // succeed and strand pending rows until the periodic net.
            Result.retry()
        } catch (c: kotlinx.coroutines.CancellationException) {
            throw c
        } catch (t: Throwable) {
            Log.w(TAG, "sync failed, will retry", t)
            Result.retry()
        }
    }

    companion object {
        private const val TAG = "SyncWorker"
        const val KEY_PULL = "pull"
        private const val ONE_SHOT = "kiara-sync-once"
        private const val PERIODIC = "kiara-sync-periodic"
        private const val MAX_PASSES = 3

        private val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        /**
         * Queue one sync soon (after any local write or app start).
         * KEEP coalesces bursts (every quiz/learn/review end enqueues) into
         * the already enqueued/running pass instead of APPEND_OR_REPLACE
         * chaining a full redundant sync per request. Safe only because
         * doWork re-checks for mid-pass writes / account changes and loops
         * — KEEP alone would strand those until the periodic sync.
         */
        fun enqueueOneShot(context: Context, pull: Boolean = false) {
            val req = OneTimeWorkRequestBuilder<SyncWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .setInputData(androidx.work.Data.Builder().putBoolean(KEY_PULL, pull).build())
                .build()
            WorkManager.getInstance(context)
                .enqueueUniqueWork(ONE_SHOT, ExistingWorkPolicy.KEEP, req)
        }

        /** Safety net: periodic catch-up even if one-shots got lost. */
        fun enqueuePeriodic(context: Context) {
            val req = PeriodicWorkRequestBuilder<SyncWorker>(6, TimeUnit.HOURS)
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context)
                .enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, req)
        }
    }
}
