package com.x0x3rq.dailybreach;

import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Comprueba la última versión publicada en GitHub Releases, descarga el APK
 * con DownloadManager y lanza el instalador de Android.
 */
final class UpdateManager {
    static final String RELEASES_API =
            "https://api.github.com/repos/0x3rq/the-daily-breach/releases/tags/android-widget-latest";
    private static final String APK_MIME = "application/vnd.android.package-archive";
    private static final String APK_FILE = "the-daily-breach-update.apk";
    private static final String PREFS = "daily_breach_update";
    private static final String KEY_LATEST_CODE = "latest_code";
    private static final String KEY_LATEST_NAME = "latest_name";
    private static final String KEY_LATEST_URL = "latest_url";
    private static final String KEY_DOWNLOAD_ID = "download_id";
    private static final String KEY_DOWNLOAD_CODE = "download_code";
    private static final Pattern VERSION_MARKER =
            Pattern.compile("dailybreach:version=([^;\\s]+);code=(\\d+)");

    static final int INSTALL_LAUNCHED = 0;
    static final int INSTALL_NEEDS_PERMISSION = 1;
    static final int INSTALL_FAILED = 2;

    interface Callback {
        void onResult(UpdateInfo info);
    }

    /** Resultado de una comprobación de versión. */
    static final class UpdateInfo {
        final boolean available;
        final int latestCode;
        final String latestName;
        final String apkUrl;
        final long size;
        final String error;

        private UpdateInfo(boolean available, int latestCode, String latestName, String apkUrl, long size, String error) {
            this.available = available;
            this.latestCode = latestCode;
            this.latestName = latestName == null ? "" : latestName;
            this.apkUrl = apkUrl;
            this.size = size;
            this.error = error;
        }

        static UpdateInfo available(int code, String name, String url, long size) {
            return new UpdateInfo(true, code, name, url, size, null);
        }

        static UpdateInfo upToDate(String name) {
            return new UpdateInfo(false, 0, name, null, 0, null);
        }

        static UpdateInfo error(String message) {
            return new UpdateInfo(false, 0, "", null, 0, message);
        }
    }

    /** Estado de una descarga en DownloadManager. */
    static final class Progress {
        final int status;
        final int percent;

        Progress(int status, int percent) {
            this.status = status;
            this.percent = percent;
        }
    }

    private UpdateManager() {
    }

    static long currentVersionCode(Context context) {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return info.getLongVersionCode();
            }
            return info.versionCode;
        } catch (Exception ignored) {
            return 0;
        }
    }

    static String currentVersionName(Context context) {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return info.versionName == null ? "" : info.versionName;
        } catch (Exception ignored) {
            return "";
        }
    }

    /** Comprueba en un hilo secundario y avisa en el hilo principal. */
    static void checkAsync(Context context, final Callback callback) {
        final Context app = context.getApplicationContext();
        Thread thread = new Thread(() -> {
            final UpdateInfo info = checkSync(app);
            if (callback != null) {
                new Handler(Looper.getMainLooper()).post(() -> callback.onResult(info));
            }
        }, "daily-breach-update-check");
        thread.setDaemon(true);
        thread.start();
    }

    /** Comprobación síncrona; nunca lanza excepciones. Se puede llamar desde segundo plano. */
    static UpdateInfo checkSync(Context context) {
        Context app = context.getApplicationContext();
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(RELEASES_API).openConnection();
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setRequestProperty("User-Agent", "TheDailyBreachWidget/" + currentVersionName(app));
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.setRequestProperty("X-GitHub-Api-Version", "2022-11-28");
            connection.setInstanceFollowRedirects(true);
            int code = connection.getResponseCode();
            if (code < 200 || code >= 300) {
                return UpdateInfo.error("GitHub respondió con HTTP " + code + ". Inténtalo de nuevo más tarde.");
            }
            String body;
            try (InputStream in = connection.getInputStream();
                 BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                StringBuilder text = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    text.append(line).append('\n');
                }
                body = text.toString();
            }

            JSONObject root = new JSONObject(body);
            JSONArray assets = root.optJSONArray("assets");
            String apkUrl = null;
            long size = 0;
            if (assets != null) {
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject asset = assets.optJSONObject(i);
                    if (asset == null) {
                        continue;
                    }
                    String name = asset.optString("name", "");
                    if (!name.endsWith(".apk")) {
                        continue;
                    }
                    apkUrl = asset.optString("browser_download_url", "");
                    size = asset.optLong("size", 0);
                    if (name.equals("the-daily-breach-widget.apk")) {
                        break;
                    }
                }
            }

            int latestCode = 0;
            String latestName = "";
            Matcher matcher = VERSION_MARKER.matcher(root.optString("body", ""));
            if (matcher.find()) {
                latestName = matcher.group(1);
                try {
                    latestCode = Integer.parseInt(matcher.group(2));
                } catch (NumberFormatException ignored) {
                    latestCode = 0;
                }
            }

            if (latestCode <= 0 || apkUrl == null || apkUrl.isEmpty()) {
                return UpdateInfo.error("La última publicación de GitHub no indica versión o APK instalable.");
            }

            long currentCode = currentVersionCode(app);
            if (latestCode > currentCode) {
                saveLatest(app, latestCode, latestName, apkUrl);
                return UpdateInfo.available(latestCode, latestName, apkUrl, size);
            }
            clearLatest(app);
            return UpdateInfo.upToDate(currentVersionName(app));
        } catch (Exception ignored) {
            return UpdateInfo.error("No se pudo conectar con GitHub. Comprueba tu conexión e inténtalo de nuevo.");
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    /** Comprobación silenciosa para el refresco diario del widget. */
    static void checkAndCache(Context context) {
        try {
            checkSync(context);
        } catch (Exception ignored) {
            // La comprobación de actualizaciones nunca debe romper el refresco de noticias.
        }
    }

    private static void saveLatest(Context context, int code, String name, String url) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit()
                .putInt(KEY_LATEST_CODE, code)
                .putString(KEY_LATEST_NAME, name)
                .putString(KEY_LATEST_URL, url)
                .apply();
    }

    private static void clearLatest(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit()
                .remove(KEY_LATEST_CODE)
                .remove(KEY_LATEST_NAME)
                .remove(KEY_LATEST_URL)
                .apply();
    }

    /** Nombre de la versión nueva si ya se comprobó que es más reciente que la instalada. */
    static String cachedLatestName(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        int code = prefs.getInt(KEY_LATEST_CODE, 0);
        if (code <= 0 || code <= currentVersionCode(context)) {
            return "";
        }
        return prefs.getString(KEY_LATEST_NAME, "");
    }

    static long startDownload(Context context, UpdateInfo info) {
        Context app = context.getApplicationContext();
        DownloadManager manager = (DownloadManager) app.getSystemService(Context.DOWNLOAD_SERVICE);
        if (manager == null || info == null || info.apkUrl == null || info.apkUrl.isEmpty()) {
            return -1;
        }
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(info.apkUrl));
            request.setTitle("The Daily Breach " + info.latestName);
            request.setDescription("Descargando actualización de la app…");
            request.setMimeType(APK_MIME);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalFilesDir(app, Environment.DIRECTORY_DOWNLOADS, APK_FILE);
            long id = manager.enqueue(request);
            app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                    .putLong(KEY_DOWNLOAD_ID, id)
                    .putInt(KEY_DOWNLOAD_CODE, info.latestCode)
                    .apply();
            return id;
        } catch (Exception ignored) {
            return -1;
        }
    }

    static Progress queryDownload(Context context, long downloadId) {
        DownloadManager manager = (DownloadManager) context.getApplicationContext()
                .getSystemService(Context.DOWNLOAD_SERVICE);
        if (manager == null) {
            return new Progress(DownloadManager.STATUS_FAILED, 0);
        }
        try (Cursor cursor = manager.query(new DownloadManager.Query().setFilterById(downloadId))) {
            if (cursor == null || !cursor.moveToFirst()) {
                return new Progress(DownloadManager.STATUS_FAILED, 0);
            }
            int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
            long done = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
            long total = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
            int percent = total > 0 ? (int) Math.max(0, Math.min(100, (done * 100) / total)) : 0;
            return new Progress(status, percent);
        } catch (RuntimeException ignored) {
            return new Progress(DownloadManager.STATUS_FAILED, 0);
        }
    }

    /**
     * Lanza el instalador del sistema para el APK descargado. Si faltan permisos
     * abre la pantalla de ajustes para permitir instalar apps desconocidas.
     */
    static int install(Context context, long downloadId) {
        Context app = context.getApplicationContext();
        DownloadManager manager = (DownloadManager) app.getSystemService(Context.DOWNLOAD_SERVICE);
        if (manager == null) {
            return INSTALL_FAILED;
        }
        Uri uri;
        try {
            uri = manager.getUriForDownloadedFile(downloadId);
        } catch (RuntimeException ignored) {
            uri = null;
        }
        if (uri == null) {
            return INSTALL_FAILED;
        }
        try {
            if (!app.getPackageManager().canRequestPackageInstalls()) {
                Intent settings = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + app.getPackageName())
                );
                settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                app.startActivity(settings);
                return INSTALL_NEEDS_PERMISSION;
            }
        } catch (RuntimeException ignored) {
            // Si no se puede consultar el permiso, se intenta instalar directamente.
        }
        try {
            Intent install = new Intent(Intent.ACTION_VIEW);
            install.setDataAndType(uri, APK_MIME);
            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            app.startActivity(install);
            return INSTALL_LAUNCHED;
        } catch (RuntimeException ignored) {
            return INSTALL_FAILED;
        }
    }

    static long pendingDownloadId(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(KEY_DOWNLOAD_ID, -1);
    }

    static int pendingDownloadCode(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt(KEY_DOWNLOAD_CODE, 0);
    }

    static void clearPendingDownload(Context context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .remove(KEY_DOWNLOAD_ID)
                .remove(KEY_DOWNLOAD_CODE)
                .apply();
    }
}
