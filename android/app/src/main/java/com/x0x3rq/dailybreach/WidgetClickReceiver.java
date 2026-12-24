package com.x0x3rq.dailybreach;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

/** Recibe el toque en una noticia del widget y abre su enlace en el navegador. */
public class WidgetClickReceiver extends BroadcastReceiver {
    static final String ACTION_OPEN_ARTICLE = "com.x0x3rq.dailybreach.action.OPEN_ARTICLE";

    @Override
    public void onReceive(Context context, Intent intent) {
        String url = intent.getDataString();
        if (url == null || url.isEmpty()) {
            url = intent.getStringExtra("url");
        }
        if (url == null || url.isEmpty()) {
            return;
        }
        Uri uri = Uri.parse(url);
        if (!"https".equalsIgnoreCase(uri.getScheme())) {
            return;
        }
        Intent open = new Intent(Intent.ACTION_VIEW, uri);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(open);
    }
}
