package cu.github.alquileres;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.AdapterView;
import android.widget.Button;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Puente nativo para la versión estática de AlquileresQva servida en localhost:8088. */
public class MainActivity extends Activity {

    private static final String TAG = "AlquileresQva";
    private static final String BASE_URL = "http://localhost:4000/";
    private static final String FALLBACK_URL = "file:///android_asset/site/index.html";
    private static final String PREFS = "alquileresqva_native_events";

    private WebView webView;
    private TextView appTitle;
    private TextView footer;
    private SharedPreferences prefs;
    private boolean fallbackLoaded;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.main);

        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        webView = findViewById(R.id.webView);
        appTitle = findViewById(R.id.appTitle);
        footer = findViewById(R.id.footer);

        configureWebView();

        findViewById(R.id.navExplore).setOnClickListener(v -> navigate("#/"));
        findViewById(R.id.navLogin).setOnClickListener(v -> navigate("#/acceso"));
        findViewById(R.id.navRegister).setOnClickListener(v -> navigate("#/acceso?tab=register"));
        findViewById(R.id.navRequests).setOnClickListener(v -> navigate("#/panel"));

        findViewById(R.id.btnPublish).setOnClickListener(v -> {
            navigate("#/panel?tab=publicar");
            footer.setText("Publicar propiedad: inicia sesión como arrendador");
        });
        findViewById(R.id.btnExit).setOnClickListener(v -> finish());

        Spinner currencySpinner = findViewById(R.id.currencySpinner);
        currencySpinner.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                String currency = parent.getItemAtPosition(position).toString();
                webView.evaluateJavascript(
                        "window.alquileresqvaCurrency=" + JSONObject.quote(currency) + ";", null);
                footer.setText("Divisa nativa seleccionada: " + currency);
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
            }
        });

        webView.loadUrl(BASE_URL);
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
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " AlquileresQvaAndroid/1.1");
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

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                Log.w(TAG, "web error " + errorCode + ": " + failingUrl + " - " + description);
                if (!fallbackLoaded && failingUrl != null && failingUrl.startsWith(BASE_URL)) {
                    fallbackLoaded = true;
                    view.loadUrl(FALLBACK_URL);
                    footer.setText("Modo local: servidor 8088 no disponible");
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
                super.onPageFinished(view, url);
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onReceivedTitle(WebView view, String title) {
                if (title != null && !title.isEmpty()) appTitle.setText(title);
            }
        });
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
                // Cada pulsación actualiza en segundo plano el índice y los feeds de Revolico.
                webView.evaluateJavascript(
                        "window.AlquileresQvaRefresh && window.AlquileresQvaRefresh();", null);
                try {
                    JSONObject event = new JSONObject(payload);
                    String label = event.optString("text");
                    if (label.isEmpty()) label = event.optString("value");
                    if (!label.isEmpty()) footer.setText(label);
                } catch (Exception ignored) {
                    footer.setText("Evento nativo capturado");
                }
            });
        }

        @JavascriptInterface
        public void onPageChange(String route) {
            Log.d(TAG, "route: " + route);
            prefs.edit().putString("last_route", route).apply();
            runOnUiThread(() -> {
                String title = "AlquileresQva";
                if (route.contains("/panel")) title = "Panel de arrendador";
                else if (route.contains("/admin")) title = "Administración";
                else if (route.contains("/acceso")) title = "Acceder";
                else if (route.contains("/recuperar")) title = "Recuperar cuenta";
                else if (route.contains("/soporte")) title = "Soporte";
                appTitle.setText(title);
            });
        }

        @JavascriptInterface
        public void updateRevolicoFeed(String payload) {
            Log.d(TAG, "revolico: " + payload);
            prefs.edit().putString("last_revolico_feed", payload).apply();
            runOnUiThread(() -> webView.evaluateJavascript(
                    "window.__updateRevolicoFeed && window.__updateRevolicoFeed(" + payload + ");", null));
        }
    }
}
