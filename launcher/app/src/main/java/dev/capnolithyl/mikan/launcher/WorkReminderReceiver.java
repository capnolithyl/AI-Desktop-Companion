package dev.capnolithyl.mikan.launcher;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Explicit alarm and notification actions; only this app and system broadcasts. */
public final class WorkReminderReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        WorkReminders.receive(context,intent);
    }
}
