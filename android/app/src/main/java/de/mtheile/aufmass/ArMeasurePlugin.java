package de.mtheile.aufmass;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.ar.core.ArCoreApk;

/** Startet die Kamera-Messung (ARCore) und liefert den gemessenen Abstand zurück. */
@CapacitorPlugin(name = "ArMeasure")
public class ArMeasurePlugin extends Plugin {

    @PluginMethod
    public void isSupported(PluginCall call) {
        JSObject r = new JSObject();
        try {
            ArCoreApk.Availability a = ArCoreApk.getInstance().checkAvailability(getContext());
            r.put("supported", a.isSupported() || a.isTransient());
            r.put("installed", a == ArCoreApk.Availability.SUPPORTED_INSTALLED);
            r.put("state", a.name());
        } catch (Exception e) {
            r.put("supported", false);
            r.put("state", "ERROR");
        }
        call.resolve(r);
    }

    @PluginMethod
    public void measure(PluginCall call) {
        Intent i = new Intent(getContext(), ArMeasureActivity.class);
        i.putExtra(ArMeasureActivity.EXTRA_TITLE, call.getString("title", "Strecke messen"));
        startActivityForResult(call, i, "measureResult");
    }

    @ActivityCallback
    private void measureResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent d = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && d != null) {
            JSObject r = new JSObject();
            r.put("horizontal", d.getDoubleExtra(ArMeasureActivity.RESULT_HORIZONTAL, 0));
            r.put("slope", d.getDoubleExtra(ArMeasureActivity.RESULT_SLOPE, 0));
            call.resolve(r);
        } else if (d != null && d.getStringExtra("error") != null) {
            call.reject(d.getStringExtra("error"));
        } else {
            JSObject r = new JSObject();
            r.put("cancelled", true);
            call.resolve(r);
        }
    }
}
