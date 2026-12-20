package com.messagevault.app;

import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.app.Notification;
import android.os.Bundle;
import android.text.TextUtils;
import java.util.*;

public class NotificationArchiveService extends NotificationListenerService {
    @Override public void onListenerConnected(){super.onListenerConnected();getSharedPreferences(ArchiveDb.PREFS,MODE_PRIVATE).edit().putBoolean("listener_connected",true).remove("capture_error").apply();}
    @Override public void onListenerDisconnected(){getSharedPreferences(ArchiveDb.PREFS,MODE_PRIVATE).edit().putBoolean("listener_connected",false).apply();super.onListenerDisconnected();}
    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        if(sbn==null||sbn.getNotification()==null)return;
        try {
            if(getSharedPreferences(ArchiveDb.PREFS,MODE_PRIVATE).getBoolean("paused",false))return;
            String pkg=sbn.getPackageName();if(pkg==null||pkg.equals(getPackageName()))return;
            Notification n=sbn.getNotification();Bundle e=n.extras;
            CharSequence title=e==null?null:e.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence text=e==null?null:e.getCharSequence(Notification.EXTRA_BIG_TEXT);
            if(TextUtils.isEmpty(text)&&e!=null)text=e.getCharSequence(Notification.EXTRA_TEXT);
            if(TextUtils.isEmpty(text)&&e!=null){CharSequence[] lines=e.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);if(lines!=null&&lines.length>0)text=TextUtils.join("\n",lines);}
            String tag=sbn.getTag()==null?"":sbn.getTag();String identity=pkg+"|"+tag+"|"+sbn.getId()+"|"+sbn.getPostTime();
            ArchiveDb archive=new ArchiveDb(this);boolean stored;try{stored=archive.put(ArchiveDb.stableKey(identity),pkg,title==null?"":title.toString(),text==null?"":text.toString(),sbn.getPostTime());}finally{archive.close();}
            android.content.SharedPreferences.Editor update=getSharedPreferences(ArchiveDb.PREFS,MODE_PRIVATE).edit().remove("capture_error");if(stored)update.putLong("last_capture_at",System.currentTimeMillis());else update.putInt("duplicates_ignored",getSharedPreferences(ArchiveDb.PREFS,MODE_PRIVATE).getInt("duplicates_ignored",0)+1);update.apply();
        } catch(Exception err) { getSharedPreferences(ArchiveDb.PREFS,MODE_PRIVATE).edit().putString("capture_error","Could not encrypt or save a notification. Check free storage and app data.").apply(); }
    }
}
