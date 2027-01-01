package com.x0x3rq.dailybreach;

import android.app.Activity;
import android.app.DownloadManager;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Pantalla principal de la app: cómo funciona el widget, añadirlo a la pantalla
 * de inicio, refrescar noticias y buscar/descargar/instalar actualizaciones
 * directamente desde GitHub Releases.
 */
public class MainActivity extends Activity {
    static final String EXTRA_OPEN_UPDATE = "open_update";
    private static final long POLL_MS = 500L;

    private TextView updateVersion;
    private TextView updateStatus;
    private TextView updateAction;
    private ProgressBar updateProgress;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private UpdateManager.UpdateInfo latestInfo;
    private long activeDownloadId = -1L;
    private boolean downloading;

    private final Runnable pollDownload = new Runnable() {
        @Override
        public void run() {
            if (!downloading || activeDownloadId <= 0) {
                return;
            }
            UpdateManager.Progress progress = UpdateManager.queryDownload(MainActivity.this, activeDownloadId);
            if (progress.status == DownloadManager.STATUS_SUCCESSFUL) {
                downloading = false;
                updateProgress.setVisibility(View.GONE);
                updateVersion.setText("Actualización descargada");
                updateStatus.setText("Pulsa «Instalar actualización» si el instalador no se abre solo.");
                setAction(getString(R.string.update_install), true, view -> installDownloaded());
                installDownloaded();
                return;
            }
            if (progress.status == DownloadManager.STATUS_FAILED) {
                downloading = false;
                activeDownloadId = -1L;
                UpdateManager.clearPendingDownload(MainActivity.this);
                updateProgress.setVisibility(View.GONE);
                updateVersion.setText("No se pudo descargar la actualización");
                updateStatus.setText("Comprueba la conexión e inténtalo de nuevo.");
                setAction(getString(R.string.update_retry), true, view -> startCheck(true));
                return;
            }
            updateProgress.setVisibility(View.VISIBLE);
            updateProgress.setProgress(Math.max(2, progress.percent));
            updateStatus.setText("Descargando actualización… " + progress.percent + " %");
            handler.postDelayed(this, POLL_MS);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        updateVersion = findViewById(R.id.update_version);
        updateStatus = findViewById(R.id.update_status);
        updateAction = findViewById(R.id.button_update_action);
        updateProgress = findViewById(R.id.update_progress);

        findViewById(R.id.button_pin_widget).setOnClickListener(view -> pinWidget());
        findViewById(R.id.button_refresh).setOnClickListener(view -> {
            WidgetRepository.refreshAsync(getApplicationContext());
            Toast.makeText(this, "Actualizando el widget.", Toast.LENGTH_SHORT).show();
        });

        boolean openUpdate = getIntent() != null && getIntent().getBooleanExtra(EXTRA_OPEN_UPDATE, false);
        if (!resumePendingDownload()) {
            startCheck(openUpdate);
        }

        if (AppWidgetManager.getInstance(this)
                .getAppWidgetIds(new ComponentName(this, BreachWidgetProvider.class)).length > 0) {
            WidgetAlarmScheduler.scheduleNext(this);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!downloading) {
            resumePendingDownload();
        }
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(pollDownload);
        super.onDestroy();
    }

    private void setAction(String text, boolean visible, View.OnClickListener listener) {
        updateAction.setText(text);
        updateAction.setVisibility(visible ? View.VISIBLE : View.GONE);
        updateAction.setOnClickListener(listener);
    }

    private void startCheck(boolean autoDownload) {
        latestInfo = null;
        updateProgress.setVisibility(View.GONE);
        updateVersion.setText(R.string.update_checking);
        updateStatus.setText(R.string.update_idle);
        setAction(getString(R.string.update_check), false, null);

        UpdateManager.checkAsync(getApplicationContext(), info -> {
            if (isFinishing() || isDestroyed()) {
                return;
            }
            latestInfo = info;
            if (info.error != null) {
                updateVersion.setText("No se pudo comprobar la actualización");
                updateStatus.setText(info.error);
                setAction(getString(R.string.update_retry), true, view -> startCheck(autoDownload));
                return;
            }
            if (!info.available) {
                updateVersion.setText("Todo al día · " + info.latestName);
                updateStatus.setText("Tienes la última versión publicada en GitHub.");
                updateProgress.setVisibility(View.GONE);
                setAction(getString(R.string.update_check), true, view -> startCheck(false));
                return;
            }
            updateVersion.setText("Nueva versión " + info.latestName + " disponible");
            updateStatus.setText(
                    "Se descargará el APK desde GitHub y se instalará encima de tu versión actual, sin borrar la app."
            );
            updateProgress.setVisibility(View.GONE);
            setAction(getString(R.string.update_download), true, view -> startDownload());
            if (autoDownload) {
                startDownload();
            }
        });
    }

    private void startDownload() {
        if (downloading || latestInfo == null || !latestInfo.available) {
            return;
        }
        downloading = true;
        activeDownloadId = UpdateManager.startDownload(this, latestInfo);
        if (activeDownloadId <= 0) {
            downloading = false;
            updateVersion.setText("No se pudo iniciar la descarga");
            updateStatus.setText("Inténtalo de nuevo en unos instantes.");
            setAction(getString(R.string.update_retry), true, view -> startCheck(true));
            return;
        }
        updateVersion.setText("Descargando " + latestInfo.latestName);
        updateStatus.setText(R.string.update_downloading);
        updateProgress.setVisibility(View.VISIBLE);
        updateProgress.setProgress(2);
        setAction("", false, null);
        handler.removeCallbacks(pollDownload);
        handler.postDelayed(pollDownload, POLL_MS);
    }

    private void installDownloaded() {
        if (activeDownloadId <= 0) {
            return;
        }
        int result = UpdateManager.install(this, activeDownloadId);
        if (result == UpdateManager.INSTALL_NEEDS_PERMISSION) {
            updateStatus.setText(
                    "Permite a The Daily Breach instalar aplicaciones desconocidas y vuelve a pulsar «Instalar actualización»."
            );
        } else if (result == UpdateManager.INSTALL_FAILED) {
            updateStatus.setText("No se pudo abrir el instalador. Vuelve a descargar la actualización.");
            UpdateManager.clearPendingDownload(this);
            activeDownloadId = -1L;
            setAction(getString(R.string.update_retry), true, view -> startCheck(true));
        }
    }

    /** Retoma una descarga en curso o ya terminada tras volver a la app. */
    private boolean resumePendingDownload() {
        long id = UpdateManager.pendingDownloadId(this);
        if (id <= 0) {
            return false;
        }
        int downloadCode = UpdateManager.pendingDownloadCode(this);
        if (downloadCode > 0 && UpdateManager.currentVersionCode(this) >= downloadCode) {
            UpdateManager.clearPendingDownload(this);
            return false;
        }
        UpdateManager.Progress progress = UpdateManager.queryDownload(this, id);
        if (progress.status == DownloadManager.STATUS_SUCCESSFUL) {
            activeDownloadId = id;
            downloading = false;
            updateProgress.setVisibility(View.GONE);
            updateVersion.setText("Actualización descargada");
            updateStatus.setText("Pulsa «Instalar actualización» para completar la actualización.");
            setAction(getString(R.string.update_install), true, view -> installDownloaded());
            return true;
        }
        if (progress.status == DownloadManager.STATUS_RUNNING
                || progress.status == DownloadManager.STATUS_PENDING
                || progress.status == DownloadManager.STATUS_PAUSED) {
            activeDownloadId = id;
            downloading = true;
            updateVersion.setText("Descargando actualización");
            updateStatus.setText(R.string.update_downloading);
            updateProgress.setVisibility(View.VISIBLE);
            updateProgress.setProgress(Math.max(2, progress.percent));
            setAction("", false, null);
            handler.removeCallbacks(pollDownload);
            handler.postDelayed(pollDownload, POLL_MS);
            return true;
        }
        UpdateManager.clearPendingDownload(this);
        return false;
    }

    private void pinWidget() {
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        if (manager.isRequestPinAppWidgetSupported()) {
            ComponentName provider = new ComponentName(this, BreachWidgetProvider.class);
            manager.requestPinAppWidget(provider, null, null);
            return;
        }
        Toast.makeText(
                this,
                "Añade el widget desde la pantalla de inicio: mantén pulsado un hueco → Widgets → The Daily Breach",
                Toast.LENGTH_LONG
        ).show();
    }
}
