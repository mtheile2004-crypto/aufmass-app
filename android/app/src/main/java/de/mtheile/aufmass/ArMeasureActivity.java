package de.mtheile.aufmass;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.opengl.GLES11Ext;
import android.opengl.GLES20;
import android.opengl.GLSurfaceView;
import android.opengl.Matrix;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.google.ar.core.Anchor;
import com.google.ar.core.ArCoreApk;
import com.google.ar.core.Camera;
import com.google.ar.core.Config;
import com.google.ar.core.Coordinates2d;
import com.google.ar.core.DepthPoint;
import com.google.ar.core.Frame;
import com.google.ar.core.HitResult;
import com.google.ar.core.Plane;
import com.google.ar.core.Point;
import com.google.ar.core.Pose;
import com.google.ar.core.Session;
import com.google.ar.core.Trackable;
import com.google.ar.core.TrackingFailureReason;
import com.google.ar.core.TrackingState;
import com.google.ar.core.exceptions.UnavailableUserDeclinedInstallationException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.List;
import java.util.Locale;
import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

/**
 * Strecke mit der Kamera messen (ARCore): Fadenkreuz auf Punkt A, setzen, Fadenkreuz auf Punkt B, setzen.
 * Ergebnis: waagerechter Abstand (für den Plan) und schräger Abstand, als Activity-Ergebnis.
 */
public class ArMeasureActivity extends Activity implements GLSurfaceView.Renderer {

    public static final String EXTRA_TITLE = "title";
    public static final String RESULT_HORIZONTAL = "horizontal";
    public static final String RESULT_SLOPE = "slope";

    private GLSurfaceView glView;
    private Overlay overlay;
    private TextView info;
    private Button btnSet, btnUse, btnReset;
    private Session session;
    private boolean installRequested = false;
    private int viewW = 1, viewH = 1, rotation = 0;
    private boolean geometryChanged = true;

    private volatile Anchor anchorA, anchorB;
    private volatile Pose aimPose = null; // aktueller Treffer unter dem Fadenkreuz
    private volatile String aimKind = "";

    // Kamerabild-Renderer
    private int camTex = -1, program, aPos, aTex;
    private FloatBuffer quadPos, quadTex;
    private final float[] quadCoords = { -1, -1, 1, -1, -1, 1, 1, 1 };
    private final float[] texCoords = new float[8];

    // Für das Overlay: Bildschirmpositionen (vom GL-Thread gesetzt)
    private final float[] view = new float[16], proj = new float[16];

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout root = new FrameLayout(this);
        glView = new GLSurfaceView(this);
        glView.setPreserveEGLContextOnPause(true);
        glView.setEGLContextClientVersion(2);
        glView.setEGLConfigChooser(8, 8, 8, 8, 16, 0);
        glView.setRenderer(this);
        glView.setRenderMode(GLSurfaceView.RENDERMODE_CONTINUOUSLY);
        root.addView(glView);
        overlay = new Overlay();
        root.addView(overlay);

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.VERTICAL);
        top.setBackgroundColor(0xCC1B5E20);
        int pad = dp(14);
        top.setPadding(pad, dp(36), pad, pad);
        TextView title = new TextView(this);
        String t = getIntent().getStringExtra(EXTRA_TITLE);
        title.setText(t != null ? t : "Strecke messen");
        title.setTextColor(Color.WHITE);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
        top.addView(title);
        info = new TextView(this);
        info.setTextColor(Color.WHITE);
        info.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        info.setText("Kamera startet …");
        top.addView(info);
        root.addView(top, new FrameLayout.LayoutParams(-1, -2, Gravity.TOP));

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setBackgroundColor(0xEEFFFFFF);
        bar.setPadding(dp(10), dp(10), dp(10), dp(28));
        btnReset = mkButton("Abbrechen", false);
        btnSet = mkButton("Punkt A setzen", true);
        btnUse = mkButton("Übernehmen", true);
        btnUse.setEnabled(false);
        bar.addView(btnReset, new LinearLayout.LayoutParams(0, dp(56), 1f));
        bar.addView(btnSet, new LinearLayout.LayoutParams(0, dp(56), 1.3f));
        bar.addView(btnUse, new LinearLayout.LayoutParams(0, dp(56), 1.1f));
        root.addView(bar, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        setContentView(root);

        btnSet.setOnClickListener(v -> onSet());
        btnUse.setOnClickListener(v -> onUse());
        btnReset.setOnClickListener(v -> {
            if (anchorA == null) { setResult(RESULT_CANCELED); finish(); return; }
            detach(); updateButtons();
        });
        updateButtons();
    }

    private Button mkButton(String text, boolean primary) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        b.setTextColor(primary ? Color.WHITE : 0xFF1C1F1C);
        b.setBackgroundColor(primary ? 0xFF2E7D32 : 0xFFE3E8E3);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(56), 1f);
        lp.setMargins(dp(4), 0, dp(4), 0);
        b.setLayoutParams(lp);
        return b;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private void detach() {
        if (anchorA != null) anchorA.detach();
        if (anchorB != null) anchorB.detach();
        anchorA = null; anchorB = null;
    }

    private void updateButtons() {
        runOnUiThread(() -> {
            if (anchorA == null) { btnSet.setText("Punkt A setzen"); btnReset.setText("Abbrechen"); }
            else if (anchorB == null) { btnSet.setText("Punkt B setzen"); btnReset.setText("Neu"); }
            else { btnSet.setText("B neu setzen"); btnReset.setText("Neu"); }
            btnUse.setEnabled(anchorA != null && anchorB != null);
            btnUse.setAlpha(btnUse.isEnabled() ? 1f : 0.5f);
        });
    }

    private void onSet() {
        Pose p = aimPose;
        Session s = session;
        if (p == null || s == null) { toastInfo("Kein Boden/keine Fläche unter dem Fadenkreuz erkannt. Handy langsam bewegen."); return; }
        Anchor a = s.createAnchor(p);
        if (anchorA == null) anchorA = a;
        else { if (anchorB != null) anchorB.detach(); anchorB = a; }
        updateButtons();
    }

    private void onUse() {
        if (anchorA == null || anchorB == null) return;
        float[] d = distances(anchorA.getPose(), anchorB.getPose());
        Intent r = new Intent();
        r.putExtra(RESULT_HORIZONTAL, (double) d[0]);
        r.putExtra(RESULT_SLOPE, (double) d[1]);
        setResult(RESULT_OK, r);
        finish();
    }

    /** [waagerecht, schräg] in Metern. ARCore: y-Achse zeigt nach oben (Schwerkraft). */
    private static float[] distances(Pose a, Pose b) {
        float dx = a.tx() - b.tx(), dy = a.ty() - b.ty(), dz = a.tz() - b.tz();
        return new float[] { (float) Math.sqrt(dx * dx + dz * dz), (float) Math.sqrt(dx * dx + dy * dy + dz * dz) };
    }

    private volatile String pendingInfo = null;
    private void toastInfo(String s) { pendingInfo = s; info.postDelayed(() -> pendingInfo = null, 3000); }

    @Override
    protected void onResume() {
        super.onResume();
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, new String[] { Manifest.permission.CAMERA }, 1);
            return;
        }
        if (session == null) {
            try {
                switch (ArCoreApk.getInstance().requestInstall(this, !installRequested)) {
                    case INSTALL_REQUESTED:
                        installRequested = true;
                        return;
                    case INSTALLED:
                        break;
                }
                session = new Session(this);
                Config cfg = new Config(session);
                cfg.setPlaneFindingMode(Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL);
                cfg.setFocusMode(Config.FocusMode.AUTO);
                cfg.setUpdateMode(Config.UpdateMode.LATEST_CAMERA_IMAGE);
                if (session.isDepthModeSupported(Config.DepthMode.AUTOMATIC)) cfg.setDepthMode(Config.DepthMode.AUTOMATIC);
                session.configure(cfg);
            } catch (UnavailableUserDeclinedInstallationException e) {
                fail("Für die Kamera-Messung wird „Google Play-Dienste für AR“ benötigt.");
                return;
            } catch (Exception e) {
                fail("Kamera-Messung ist auf diesem Gerät nicht möglich: " + e.getMessage());
                return;
            }
        }
        try {
            session.resume();
        } catch (Exception e) {
            fail("Kamera konnte nicht gestartet werden: " + e.getMessage());
            return;
        }
        glView.onResume();
        geometryChanged = true;
    }

    private void fail(String msg) {
        Intent r = new Intent();
        r.putExtra("error", msg);
        setResult(RESULT_CANCELED, r);
        finish();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (results.length == 0 || results[0] != PackageManager.PERMISSION_GRANTED) fail("Ohne Kamera-Erlaubnis geht die Kamera-Messung nicht.");
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (session != null) { glView.onPause(); session.pause(); }
    }

    @Override
    protected void onDestroy() {
        if (session != null) { session.close(); session = null; }
        super.onDestroy();
    }

    // ---------- OpenGL ----------

    @Override
    public void onSurfaceCreated(GL10 gl, EGLConfig config) {
        GLES20.glClearColor(0f, 0f, 0f, 1f);
        int[] t = new int[1];
        GLES20.glGenTextures(1, t, 0);
        camTex = t[0];
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, camTex);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR);
        String vs = "attribute vec4 a_Position; attribute vec2 a_TexCoord; varying vec2 v_TexCoord;"
            + "void main() { gl_Position = a_Position; v_TexCoord = a_TexCoord; }";
        String fs = "#extension GL_OES_EGL_image_external : require\n"
            + "precision mediump float; varying vec2 v_TexCoord; uniform samplerExternalOES sTexture;"
            + "void main() { gl_FragColor = texture2D(sTexture, v_TexCoord); }";
        program = GLES20.glCreateProgram();
        GLES20.glAttachShader(program, shader(GLES20.GL_VERTEX_SHADER, vs));
        GLES20.glAttachShader(program, shader(GLES20.GL_FRAGMENT_SHADER, fs));
        GLES20.glLinkProgram(program);
        aPos = GLES20.glGetAttribLocation(program, "a_Position");
        aTex = GLES20.glGetAttribLocation(program, "a_TexCoord");
        quadPos = buf(quadCoords);
        quadTex = buf(new float[8]);
    }

    private static FloatBuffer buf(float[] a) {
        FloatBuffer b = ByteBuffer.allocateDirect(a.length * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();
        b.put(a).position(0);
        return b;
    }

    private static int shader(int type, String src) {
        int s = GLES20.glCreateShader(type);
        GLES20.glShaderSource(s, src);
        GLES20.glCompileShader(s);
        return s;
    }

    @Override
    public void onSurfaceChanged(GL10 gl, int width, int height) {
        GLES20.glViewport(0, 0, width, height);
        viewW = width; viewH = height;
        rotation = getWindowManager().getDefaultDisplay().getRotation();
        geometryChanged = true;
    }

    @Override
    public void onDrawFrame(GL10 gl) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT | GLES20.GL_DEPTH_BUFFER_BIT);
        Session s = session;
        if (s == null) return;
        try {
            if (geometryChanged) { s.setDisplayGeometry(rotation, viewW, viewH); geometryChanged = false; }
            s.setCameraTextureName(camTex);
            Frame frame = s.update();
            if (frame.hasDisplayGeometryChanged() || quadTex.get(0) == 0 && quadTex.get(1) == 0) {
                frame.transformCoordinates2d(Coordinates2d.OPENGL_NORMALIZED_DEVICE_COORDINATES, quadCoords, Coordinates2d.TEXTURE_NORMALIZED, texCoords);
                quadTex.put(texCoords).position(0);
            }
            drawBackground();
            Camera cam = frame.getCamera();
            if (cam.getTrackingState() != TrackingState.TRACKING) {
                aimPose = null;
                String why = "Handy langsam hin und her bewegen …";
                if (cam.getTrackingFailureReason() == TrackingFailureReason.INSUFFICIENT_LIGHT) why = "Zu dunkel für die Kamera-Messung.";
                else if (cam.getTrackingFailureReason() == TrackingFailureReason.EXCESSIVE_MOTION) why = "Langsamer bewegen.";
                else if (cam.getTrackingFailureReason() == TrackingFailureReason.INSUFFICIENT_FEATURES) why = "Zu wenig Struktur im Bild. Auf Boden mit Muster zielen.";
                overlay.update(why, null, null, null, false);
                return;
            }
            cam.getViewMatrix(view, 0);
            cam.getProjectionMatrix(proj, 0, 0.05f, 200f);
            // Treffer unter dem Fadenkreuz (Bildmitte)
            Pose hit = null; String kind = "";
            List<HitResult> hits = frame.hitTest(viewW / 2f, viewH / 2f);
            for (HitResult h : hits) {
                Trackable tr = h.getTrackable();
                if (tr instanceof Plane && ((Plane) tr).isPoseInPolygon(h.getHitPose())) { hit = h.getHitPose(); kind = "Fläche"; break; }
                if (tr instanceof DepthPoint) { hit = h.getHitPose(); kind = "Tiefe"; break; }
                if (tr instanceof Point && hit == null) { hit = h.getHitPose(); kind = "Punkt"; }
            }
            aimPose = hit; aimKind = kind;
            float[] a = anchorA != null && anchorA.getTrackingState() == TrackingState.TRACKING ? project(anchorA.getPose()) : null;
            float[] b = anchorB != null && anchorB.getTrackingState() == TrackingState.TRACKING ? project(anchorB.getPose()) : null;
            String text;
            if (anchorA == null) text = hit != null ? "Fadenkreuz auf Punkt A legen und „Punkt A setzen“ tippen." : "Suche Boden … Handy langsam bewegen, Boden anvisieren.";
            else if (anchorB == null) {
                if (hit != null) { float[] d = distances(anchorA.getPose(), hit); text = fmt(d) + "  → jetzt zu Punkt B zielen"; }
                else text = "Kein Treffer unter dem Fadenkreuz. Auf den Boden zielen.";
            } else text = fmt(distances(anchorA.getPose(), anchorB.getPose())) + "  ✓";
            float[] aimEnd = (anchorA != null && anchorB == null && hit != null) ? new float[] { viewW / 2f, viewH / 2f } : null;
            String pi = pendingInfo;
            overlay.update(pi != null ? pi : text, a, b != null ? b : aimEnd, null, hit != null);
        } catch (Exception e) {
            overlay.update("Fehler: " + e.getMessage(), null, null, null, false);
        }
    }

    private static String fmt(float[] d) {
        return String.format(Locale.GERMANY, "waagerecht %.2f m (schräg %.2f m)", d[0], d[1]);
    }

    private float[] project(Pose p) {
        float[] w = { p.tx(), p.ty(), p.tz(), 1f }, v = new float[4], c = new float[4];
        Matrix.multiplyMV(v, 0, view, 0, w, 0);
        Matrix.multiplyMV(c, 0, proj, 0, v, 0);
        if (c[3] <= 0) return null;
        return new float[] { (c[0] / c[3] + 1f) / 2f * viewW, (1f - c[1] / c[3]) / 2f * viewH };
    }

    private void drawBackground() {
        GLES20.glDisable(GLES20.GL_DEPTH_TEST);
        GLES20.glDepthMask(false);
        GLES20.glUseProgram(program);
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, camTex);
        GLES20.glVertexAttribPointer(aPos, 2, GLES20.GL_FLOAT, false, 0, quadPos);
        GLES20.glVertexAttribPointer(aTex, 2, GLES20.GL_FLOAT, false, 0, quadTex);
        GLES20.glEnableVertexAttribArray(aPos);
        GLES20.glEnableVertexAttribArray(aTex);
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
        GLES20.glDisableVertexAttribArray(aPos);
        GLES20.glDisableVertexAttribArray(aTex);
        GLES20.glDepthMask(true);
        GLES20.glEnable(GLES20.GL_DEPTH_TEST);
    }

    // ---------- Overlay (Fadenkreuz, Punkte, Linie) ----------

    private class Overlay extends View {
        private final Paint line = new Paint(Paint.ANTI_ALIAS_FLAG), dot = new Paint(Paint.ANTI_ALIAS_FLAG), cross = new Paint(Paint.ANTI_ALIAS_FLAG);
        private volatile float[] pa, pb;
        private volatile boolean hasHit;
        Overlay() {
            super(ArMeasureActivity.this);
            line.setColor(0xFFFFEB3B); line.setStrokeWidth(dp(3));
            dot.setColor(0xFFFF1744);
            cross.setStyle(Paint.Style.STROKE); cross.setStrokeWidth(dp(2));
        }
        void update(String text, float[] a, float[] b, Object unused, boolean hit) {
            pa = a; pb = b; hasHit = hit;
            runOnUiThread(() -> { info.setText(text); invalidate(); });
        }
        @Override protected void onDraw(Canvas c) {
            float[] a = pa, b = pb;
            if (a != null && b != null) c.drawLine(a[0], a[1], b[0], b[1], line);
            if (a != null) { c.drawCircle(a[0], a[1], dp(9), dot); }
            if (b != null && anchorB != null) { c.drawCircle(b[0], b[1], dp(9), dot); }
            float cx = getWidth() / 2f, cy = getHeight() / 2f, r = dp(16);
            cross.setColor(hasHit ? 0xFF00E676 : 0xFFFFFFFF);
            c.drawCircle(cx, cy, r, cross);
            c.drawLine(cx - r * 1.8f, cy, cx - r * 0.5f, cy, cross);
            c.drawLine(cx + r * 0.5f, cy, cx + r * 1.8f, cy, cross);
            c.drawLine(cx, cy - r * 1.8f, cx, cy - r * 0.5f, cross);
            c.drawLine(cx, cy + r * 0.5f, cx, cy + r * 1.8f, cross);
        }
    }
}
