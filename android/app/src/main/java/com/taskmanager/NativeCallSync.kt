package com.taskmanager

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.provider.CallLog
import android.telecom.PhoneAccountHandle
import android.telephony.SubscriptionManager
import android.telephony.TelephonyManager
import android.util.Log
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.Executors

object NativeCallSync {

    private const val TAG = "NativeCallSync"

    @JvmField
    val executor = Executors.newSingleThreadExecutor()

    private fun prefs(context: Context) =
        context.getSharedPreferences("native_call_sync", Context.MODE_PRIVATE)

    @JvmStatic
    @Synchronized
    fun configure(context: Context, userId: String, legacyTimestamp: Double) {
        val preferences = prefs(context)
        val edit = preferences.edit().putString("user", userId)

        if (!preferences.contains("timestamp") && userId.isNotEmpty()) {
            edit.putLong("timestamp", legacyTimestamp.toLong())
                .putLong("row", Long.MAX_VALUE)
        }

        if (!preferences.contains("installation")) {
            edit.putString("installation", UUID.randomUUID().toString())
        }
        check(edit.commit()) { "Unable to save sync session" }
        if (userId.isNotEmpty()) {
            CallService.schedule(context)
            CallService.schedulePeriodic(context)
        }
    }

    @JvmStatic
    fun sync(context: Context): Int {
        val preferences = prefs(context)
        val userId = preferences.getString("user", "").orEmpty()
        val employeeId = userId.toLongOrNull() ?: return 0

        if (ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.READ_CALL_LOG
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            Log.i(TAG, "Skipped: call-log permission missing")
            return 0
        }

        val timestamp = preferences.getLong("timestamp", 0)
        val lastRowId = preferences.getLong("row", -1)
        val migrating = !preferences.getBoolean("captureMigrated", false)
        val installation = checkNotNull(preferences.getString("installation", null))
        val pendingPrefix = "pending:$userId:"
        val dateColumn = CallLog.Calls.DATE
        val idColumn = CallLog.Calls._ID

        val projection = arrayOf(
            idColumn,
            dateColumn,
            CallLog.Calls.NUMBER,
            CallLog.Calls.DURATION,
            CallLog.Calls.TYPE,
            CallLog.Calls.CACHED_NAME,
            CallLog.Calls.PHONE_ACCOUNT_COMPONENT_NAME,
            CallLog.Calls.PHONE_ACCOUNT_ID
        )

        val selection = "$idColumn > ?"
        val selectionArgs = arrayOf(preferences.getLong("capturedRow", -1).toString())
        val sortOrder = "$idColumn ASC"

        // The API expects IST without a timezone suffix.
        val format = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("Asia/Kolkata")
        }

        val callLogs = checkNotNull(context.contentResolver.query(
            CallLog.Calls.CONTENT_URI,
            projection,
            selection,
            selectionArgs,
            sortOrder
        )) { "Call-log provider did not return a cursor" }

        callLogs.use { cursor ->
            while (cursor.moveToNext()) {
                if (Thread.currentThread().isInterrupted) {
                    throw InterruptedException()
                }
                if (preferences.getString("user", "") != userId) {
                    return 0
                }

                val id = cursor.getLong(0)
                val date = cursor.getLong(1)
                if (migrating && (date < timestamp || (date == timestamp && id <= lastRowId))) {
                    if (!saveCapture(context, userId, id)) return 0
                    continue
                }
                val sim = try {
                    resolveCallSim(
                        context = context,
                        accountComponent = cursor.getString(6),
                        accountId = cursor.getString(7)
                    )
                } catch (error: RuntimeException) {
                    Log.w(TAG, "SIM metadata unavailable: ${error.javaClass.simpleName}")
                    CallSim()
                }
                val sourceId = "tms:$installation:$id:$date"

                val payload = JSONObject()
                    .put("empl_id", employeeId)
                    .put("phone_Number", cursor.getString(2).orEmpty())
                    .put("employee_Code", "0")
                    .put("role_id", 0)
                    .put("date_Time", format.format(Date(date)))
                    .put("call_Duration", cursor.getLong(3))
                    .put("call_Type", cursor.getInt(4).toString())
                    .put(
                        "caller_Name",
                        cursor.getString(5)?.takeIf { it.isNotBlank() } ?: "Unknown"
                    )
                    .put("callerId", sourceId)
                    .put("simNo", sim.slotNumber ?: JSONObject.NULL)
                    .put("simMobileNo", sim.mobileNumber ?: JSONObject.NULL)

                if (!saveCapture(context, userId, id, pendingPrefix + sourceId, payload)) {
                    return 0
                }
            }
        }

        synchronized(this) {
            if (preferences.getString("user", "") != userId) return 0
            if (migrating) {
                check(preferences.edit().putBoolean("captureMigrated", true).commit()) {
                    "Unable to finish checkpoint migration"
                }
            }
        }

        var uploaded = 0
        var failed = 0
        for ((key, value) in preferences.all) {
            if (!key.startsWith(pendingPrefix) || value !is String) continue
            if (Thread.currentThread().isInterrupted) throw InterruptedException()
            if (preferences.getString("user", "") != userId) break

            try {
                post(JSONObject(value))
            } catch (error: IOException) {
                throw error
            } catch (_: JSONException) {
                failed++
                continue
            } catch (_: IllegalStateException) {
                failed++
                continue
            }

            check(preferences.edit().remove(key).commit()) {
                "Unable to remove acknowledged call from sync queue"
            }
            uploaded++
        }

        Log.i(TAG, "Sync complete: acknowledged=$uploaded, pending=$failed")
        check(failed == 0) { "$failed call log(s) were not acknowledged by the API" }
        return uploaded
    }

    @Synchronized
    private fun saveCapture(
        context: Context,
        userId: String,
        id: Long,
        key: String? = null,
        payload: JSONObject? = null
    ): Boolean {
        val preferences = prefs(context)
        if (preferences.getString("user", "") != userId) return false
        val edit = preferences.edit().putLong("capturedRow", id)
        if (key != null && payload != null) edit.putString(key, payload.toString())
        check(edit.commit()) { "Unable to save captured call" }
        return true
    }

    private data class CallSim(
        val slotNumber: String? = null,
        val mobileNumber: String? = null
    )

    @Suppress("DEPRECATION")
    private fun resolveCallSim(
        context: Context,
        accountComponent: String?,
        accountId: String?
    ): CallSim {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return CallSim()
        if (accountComponent.isNullOrBlank() || accountId.isNullOrBlank()) {
            return CallSim()
        }

        val component = ComponentName.unflattenFromString(accountComponent)
            ?: return CallSim()

        val telephony = context.getSystemService(TelephonyManager::class.java)
            ?: return CallSim()

        val subscriptions = context.getSystemService(SubscriptionManager::class.java)
            ?: return CallSim()

        val handle = PhoneAccountHandle(component, accountId)

        val simTelephony = try {
            telephony.createForPhoneAccountHandle(handle)
        } catch (_: SecurityException) {
            null
        } ?: return CallSim()

        val subscriptionId = try {
            simTelephony.subscriptionId
        } catch (_: SecurityException) {
            return CallSim()
        }

        if (!SubscriptionManager.isValidSubscriptionId(subscriptionId)) {
            return CallSim()
        }

        val slotNumber = try {
            subscriptions.getActiveSubscriptionInfo(subscriptionId)
                ?.simSlotIndex
                ?.takeIf { it >= 0 }
                ?.let { (it + 1).toString() }
        } catch (_: SecurityException) {
            null
        }

        val mobileNumber = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                subscriptions.getPhoneNumber(subscriptionId)
            } else {
                simTelephony.line1Number
            }
        } catch (_: SecurityException) {
            null
        }

        return CallSim(
            slotNumber = slotNumber,
            mobileNumber = mobileNumber?.trim()?.takeIf { it.isNotEmpty() }
        )
    }

    private fun post(payload: JSONObject) {
        val connection = URL(
            "https://studentapinew.university99.com/api/CallMonitoring/insert-call"
        ).openConnection() as HttpURLConnection

        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 15_000
            connection.readTimeout = 20_000
            connection.doOutput = true
            connection.setRequestProperty(
                "Content-Type",
                "application/json; charset=utf-8"
            )

            connection.outputStream.use {
                it.write(payload.toString().toByteArray(Charsets.UTF_8))
            }

            val status = connection.responseCode
            Log.i(TAG, "POST insert-call HTTP $status")
            if (status == 401 || status == 403 || status == 429) {
                throw IOException("HTTP $status")
            }
            check(status in 200..299) { "HTTP $status" }

            val body = connection.inputStream.bufferedReader().use { it.readText() }
            check(isAcknowledged(JSONObject(body))) {
                "API did not acknowledge call insertion"
            }
        } finally {
            connection.disconnect()
        }
    }

    internal fun isAcknowledged(response: JSONObject): Boolean {
        val result = when (val data = response.opt("data")) {
            is JSONObject -> data
            is JSONArray -> data.optJSONObject(0)
            else -> null
        }
        val receipt = result?.takeIf { it.has("status") || it.has("Status") } ?: response
        val status = receipt.optString("status", receipt.optString("Status"))
            .trim().uppercase(Locale.ROOT)
        val callId = receipt.optLong(
            "newCallID", receipt.optLong("newCallId", receipt.optLong("NewCallID"))
        )
        return response.opt("isSuccess") != false &&
            result?.opt("isSuccess") != false &&
            callId > 0 &&
            (status == "INSERTED" || status == "DUPLICATE")
    }
}
