package com.protask.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.util.concurrent.Executors

/**
 * Non-exported receiver for explicit widget list item PendingIntents.
 * Keeps ACTION_WIDGET_ITEM_CLICK unreachable from external apps.
 */
class ProtaskWidgetClickReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ProtaskWidgetProvider.itemClickAction(context)) return
        val itemAction = intent.getStringExtra(ProtaskWidgetProvider.EXTRA_ITEM_ACTION) ?: return
        val taskId = intent.getStringExtra(ProtaskWidgetProvider.EXTRA_TASK_ID) ?: return

        when (itemAction) {
            ProtaskWidgetProvider.ITEM_ACTION_TOGGLE -> {
                val pendingResult = goAsync()
                val appContext = context.applicationContext
                toggleExecutor.execute {
                    try {
                        if (WidgetStore.toggleTask(appContext, taskId) != null) {
                            ProtaskWidgetProvider.refreshAll(appContext)
                        }
                    } finally {
                        pendingResult.finish()
                    }
                }
            }
            ProtaskWidgetProvider.ITEM_ACTION_EDIT -> {
                ProtaskWidgetProvider.launchAppWithAction(
                    context,
                    ProtaskWidgetProvider.ACTION_EDIT_TASK,
                    taskId
                )
            }
        }
    }

    companion object {
        private val toggleExecutor = Executors.newSingleThreadExecutor()
    }
}
