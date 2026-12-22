package cu.github.alquileres;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * WebView de AlquileresQva con barra inferior de botones transparentes e
 * iconografiados: Explorar, Solicitudes, Publicar, Avisos y Entrar/Salir.
 */
public class MainActivity extends Activity {

    private static final String TAG = "AlquileresQva";
    private static final String BASE_URL = "http://localhost:4000/";
    private static final String FALLBACK_URL = "file:///android_asset/site/index.html";
    private static final String PREFS = "alquileresqva_native_events";
    private static final String CHANNEL_ID = "alquileresqva_publicaciones";
    private static final int NOTIFICATION_PERMISSION = 41;
    private static final int FILE_CHOOSER_REQUEST = 42;
    private static final int LOCATION_PERMISSION = 43;

    private WebView webView;
    private SharedPreferences prefs;
    private TextView accountButton;
    private ValueCallback<Uri[]> filePathCallback;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private String pendingGeoOrigin;
    private boolean fallbackLoaded;
    private boolean loggedIn;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.main);

        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        webView = findViewById(R.id.webView);
        accountButton = findViewById(R.id.btnExit);

        configureWebView();
        setAccountLabel(false);
        setupNotifications();

        // Cada toque actualiza el contenido (GitHub + Revolico) y luego navega.
        findViewById(R.id.navExplore).setOnClickListener(v -> {
            refreshContent();
            navigate("#/");
        });
        findViewById(R.id.navRequests).setOnClickListener(v -> {
            refreshContent();
            navigate("#/panel");
        });
        findViewById(R.id.btnPublish).setOnClickListener(v -> {
            refreshContent();
            navigate("#/panel?tab=publicar");
        });
        // Se reutiliza el id navLogin para el botón Avisos de la barra inferior.
        findViewById(R.id.navLogin).setOnClickListener(v -> {
            refreshContent();
            navigate("#/panel?tab=notificaciones");
        });
        findViewById(R.id.navRegister).setOnClickListener(v -> navigate("#/acceso?tab=register"));
        findViewById(R.id.btnExit).setOnClickListener(v -> {
            refreshContent();
            if (loggedIn) {
                setAccountLabel(false);
                webView.evaluateJavascript(
                        "window.localStorage.removeItem('rentafacil_token');"
                                + "window.location.hash='#/';window.location.reload();", null);
            } else {
                navigate("#/acceso");
            }
        });

        webView.loadUrl(BASE_URL);
    }

    /** Pide a la web que vuelva a descargar el índice y los anuncios. */
    private void refreshContent() {
        webView.evaluateJavascript(
                "window.AlquileresQvaRefresh && window.AlquileresQvaRefresh();", null);
    }

    /** Muestra "Salir" con sesión iniciada y "Entrar" sin sesión. */
    private void setAccountLabel(boolean loggedIn) {
        this.loggedIn = loggedIn;
        if (accountButton != null) {
            accountButton.setText(loggedIn ? "Salir" : "Entrar");
        }
    }

    /** Crea el canal de avisos y pide permiso de notificaciones en Android 13+. */
    private void setupNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager =
                    (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                NotificationChannel channel = new NotificationChannel(
                        CHANNEL_ID,
                        "Nuevas publicaciones",
                        NotificationManager.IMPORTANCE_DEFAULT);
                channel.setDescription("Avisos de nuevas publicaciones en la web de AlquileresQva");
                manager.createNotificationChannel(channel);
            }
        }
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                        != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(
                    new String[] {"android.permission.POST_NOTIFICATIONS"},
                    NOTIFICATION_PERMISSION);
        }
    }

    /** Notificación nativa de una publicación nueva detectada por la web embebida. */
    private void showPublicationNotification(String title, String body) {
        NotificationManager manager =
                (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                        != PackageManager.PERMISSION_GRANTED) {
            Log.d(TAG, "notificación sin permiso");
            return;
        }

        Intent intent = new Intent(this, MainActivity.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pending = PendingIntent.getActivity(this, 0, intent, flags);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        builder.setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(pending)
                .setAutoCancel(true);
        manager.notify((int) (System.currentTimeMillis() & 0x7fffffff), builder.build());
    }

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setGeolocationEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " AlquileresQvaAndroid/1.8");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setAllowUniversalAccessFromFileURLs(true);
        }

        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(request.getUrl().toString());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrl(url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()
                        && !fallbackLoaded
                        && request.getUrl().toString().startsWith(BASE_URL)) {
                    fallbackLoaded = true;
                    view.loadUrl(FALLBACK_URL);
                    return;
                }
                super.onReceivedError(view, request, error);
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                Log.w(TAG, "web error " + errorCode + ": " + failingUrl + " - " + description);
                if (!fallbackLoaded && failingUrl != null && failingUrl.startsWith(BASE_URL)) {
                    fallbackLoaded = true;
                    view.loadUrl(FALLBACK_URL);
                    return;
                }
                super.onReceivedError(view, errorCode, description, failingUrl);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                Log.d(TAG, "page: " + url);
                view.evaluateJavascript("document.body.classList.add('android-app');", null);
                injectFeed(view, "revolico/feeds.json");
                injectFeed(view, "revolico/feeds-national.json");
                injectFeed(view, "revolico/feeds-vacacional.json");
                super.onPageFinished(view, url);
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;

                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("image/*");
                try {
                    startActivityForResult(
                            Intent.createChooser(intent, "Selecciona una foto"),
                            FILE_CHOOSER_REQUEST);
                    return true;
                } catch (ActivityNotFoundException error) {
                    filePathCallback = null;
                    Toast.makeText(
                            MainActivity.this,
                            "No hay una app instalada para elegir fotos.",
                            Toast.LENGTH_SHORT).show();
                    return false;
                }
            }

            /** El mapa pide la ubicación: se concede tras el permiso de Android. */
            @Override
            public void onGeolocationPermissionsShowPrompt(
                    String origin,
                    GeolocationPermissions.Callback callback) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                        && checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                                != PackageManager.PERMISSION_GRANTED) {
                    pendingGeoCallback = callback;
                    pendingGeoOrigin = origin;
                    requestPermissions(
                            new String[] {
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                            },
                            LOCATION_PERMISSION);
                    return;
                }
                callback.invoke(origin, true, false);
            }
        });
    }

    /** Responde a la petición de ubicación del mapa cuando el usuario decide. */
    @Override
    public void onRequestPermissionsResult(
            int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == LOCATION_PERMISSION && pendingGeoCallback != null) {
            boolean granted = grantResults.length > 0
                    && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            pendingGeoCallback.invoke(pendingGeoOrigin, granted, false);
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    /** Devuelve a la web la foto elegida en el selector del sistema. */
    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != FILE_CHOOSER_REQUEST) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        if (filePathCallback == null) return;

        Uri[] results = null;
        if (resultCode == Activity.RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int count = data.getClipData().getItemCount();
                results = new Uri[count];
                for (int index = 0; index < count; index++) {
                    results[index] = data.getClipData().getItemAt(index).getUri();
                }
            } else if (data.getData() != null) {
                results = new Uri[] {data.getData()};
            }
        }
        filePathCallback.onReceiveValue(results);
        filePathCallback = null;
    }

    private void injectFeed(WebView view, String assetName) {
        String payload = readAsset(assetName);
        if (payload == null) {
            Log.w(TAG, "feed missing: " + assetName);
            return;
        }
        Log.d(TAG, "feed: " + assetName + " (" + payload.length() + " chars)");
        String js = "window.__updateRevolicoFeed && window.__updateRevolicoFeed(JSON.parse("
                + JSONObject.quote(payload) + "));";
        view.evaluateJavascript(js, null);
    }

    private String readAsset(String assetName) {
        try (InputStream input = getAssets().open(assetName)) {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException error) {
            Log.e(TAG, "No se pudo leer " + assetName, error);
            return null;
        }
    }

    private boolean handleUrl(String url) {
        if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("file://")) {
            return false;
        }
        if (url.startsWith("tel:") || url.startsWith("mailto:") || url.startsWith("whatsapp:")) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (ActivityNotFoundException ignored) {
                Toast.makeText(this, "No hay una app instalada para abrir este enlace.", Toast.LENGTH_SHORT).show();
            }
            return true;
        }
        return true;
    }

    private void navigate(String hash) {
        webView.evaluateJavascript("window.location.hash=" + JSONObject.quote(hash) + ";", null);
    }

    @Override
    public void onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    /** Recibe los eventos de campos y botones emitidos por la versión web. */
    public class AndroidBridge {
        @JavascriptInterface
        public void onUiEvent(String payload) {
            Log.d(TAG, "ui: " + payload);
            prefs.edit().putString("last_ui_event", payload).apply();
            runOnUiThread(() -> {
                refreshContent();
                try {
                    JSONObject event = new JSONObject(payload);
                    String label = event.optString("text");
                    if (label.isEmpty()) label = event.optString("value");
                    if (!label.isEmpty()) Log.d(TAG, "evento: " + label);
                } catch (Exception ignored) {
                    Log.d(TAG, "evento nativo capturado");
                }
            });
        }

        @JavascriptInterface
        public void onPageChange(String route) {
            Log.d(TAG, "route: " + route);
            prefs.edit().putString("last_route", route).apply();
        }

        @JavascriptInterface
        public void updateRevolicoFeed(String payload) {
            Log.d(TAG, "revolico: " + payload);
            prefs.edit().putString("last_revolico_feed", payload).apply();
            runOnUiThread(() -> webView.evaluateJavascript(
                    "window.__updateRevolicoFeed && window.__updateRevolicoFeed(" + payload + ");", null));
        }

        @JavascriptInterface
        public void setAccountLabel(boolean loggedIn) {
            runOnUiThread(() -> MainActivity.this.setAccountLabel(loggedIn));
        }

        /** Aviso nativo de una publicación nueva de la web. */
        @JavascriptInterface
        public void notifyPublication(String title, String body) {
            Log.d(TAG, "publicacion: " + title);
            String safeTitle = title == null || title.isEmpty() ? "AlquileresQva" : title;
            String safeBody = body == null ? "" : body;
            runOnUiThread(() -> showPublicationNotification(safeTitle, safeBody));
        }
    }
}
