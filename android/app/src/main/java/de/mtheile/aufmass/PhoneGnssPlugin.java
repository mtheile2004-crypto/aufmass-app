package de.mtheile.aufmass;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.GnssStatus;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Handy-GNSS direkt vom GPS-Chip (GPS_PROVIDER), ohne WLAN-/Mobilfunk-Ortung.
 * Meldet zusätzlich, wie viele Satelliten genutzt werden und wie viele davon auf L5/E5a (zweite Frequenz) laufen.
 */
@CapacitorPlugin(name = "PhoneGnss")
public class PhoneGnssPlugin extends Plugin {

    private LocationManager lm;
    private LocationListener listener;
    private GnssStatus.Callback statusCb;
    private volatile JSObject lastStatus = null;

    private boolean hasPermission() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void start(PluginCall call) {
        if (!hasPermission()) { call.reject("Keine Berechtigung für den genauen Standort"); return; }
        lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        if (lm == null || !lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) { call.reject("GPS ist ausgeschaltet"); return; }
        getActivity().runOnUiThread(() -> {
            try {
                stopInternal();
                listener = new LocationListener() {
                    @Override public void onLocationChanged(Location l) {
                        JSObject o = new JSObject();
                        o.put("lat", l.getLatitude());
                        o.put("lon", l.getLongitude());
                        o.put("acc", l.hasAccuracy() ? l.getAccuracy() : 99);
                        if (l.hasAltitude()) o.put("alt", l.getAltitude());
                        if (Build.VERSION.SDK_INT >= 26 && l.hasVerticalAccuracy()) o.put("altAcc", l.getVerticalAccuracyMeters());
                        if (l.hasSpeed()) o.put("speed", l.getSpeed());
                        o.put("t", System.currentTimeMillis());
                        JSObject st = lastStatus;
                        if (st != null) { o.put("used", st.optInt("used")); o.put("l5", st.optInt("l5")); }
                        notifyListeners("position", o);
                    }
                    @Override public void onStatusChanged(String p, int s, Bundle b) {}
                    @Override public void onProviderEnabled(String p) {}
                    @Override public void onProviderDisabled(String p) {
                        JSObject o = new JSObject(); o.put("error", "GPS wurde ausgeschaltet"); notifyListeners("gnss", o);
                    }
                };
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 500, 0f, listener, Looper.getMainLooper());
                statusCb = new GnssStatus.Callback() {
                    @Override public void onSatelliteStatusChanged(GnssStatus s) {
                        int visible = s.getSatelliteCount(), used = 0, l5 = 0, l5used = 0;
                        int gps = 0, gal = 0, glo = 0, bds = 0, other = 0;
                        float cnSum = 0; int cnN = 0;
                        for (int i = 0; i < visible; i++) {
                            boolean isL5 = s.hasCarrierFrequencyHz(i) && s.getCarrierFrequencyHz(i) > 1.16e9f && s.getCarrierFrequencyHz(i) < 1.19e9f;
                            if (isL5) l5++;
                            if (!s.usedInFix(i)) continue;
                            used++;
                            if (isL5) l5used++;
                            cnSum += s.getCn0DbHz(i); cnN++;
                            switch (s.getConstellationType(i)) {
                                case GnssStatus.CONSTELLATION_GPS: gps++; break;
                                case GnssStatus.CONSTELLATION_GALILEO: gal++; break;
                                case GnssStatus.CONSTELLATION_GLONASS: glo++; break;
                                case GnssStatus.CONSTELLATION_BEIDOU: bds++; break;
                                default: other++;
                            }
                        }
                        JSObject o = new JSObject();
                        o.put("visible", visible);
                        o.put("used", used);
                        o.put("l5", l5used);
                        o.put("l5visible", l5);
                        o.put("gps", gps); o.put("galileo", gal); o.put("glonass", glo); o.put("beidou", bds); o.put("other", other);
                        o.put("cn0", cnN > 0 ? Math.round(cnSum / cnN) : 0);
                        lastStatus = o;
                        notifyListeners("gnss", o);
                    }
                };
                lm.registerGnssStatusCallback(statusCb, new android.os.Handler(Looper.getMainLooper()));
                call.resolve();
            } catch (Exception e) {
                call.reject("GNSS-Start fehlgeschlagen: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> { stopInternal(); call.resolve(); });
    }

    private void stopInternal() {
        try { if (lm != null && listener != null) lm.removeUpdates(listener); } catch (Exception ignored) {}
        try { if (lm != null && statusCb != null) lm.unregisterGnssStatusCallback(statusCb); } catch (Exception ignored) {}
        listener = null;
        statusCb = null;
    }

    @Override
    protected void handleOnDestroy() { stopInternal(); }
}
