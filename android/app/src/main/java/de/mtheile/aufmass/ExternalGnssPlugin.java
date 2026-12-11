package de.mtheile.aufmass;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.hoho.android.usbserial.driver.UsbSerialDriver;
import com.hoho.android.usbserial.driver.UsbSerialPort;
import com.hoho.android.usbserial.driver.UsbSerialProber;
import com.hoho.android.usbserial.util.SerialInputOutputManager;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Externer GNSS-/RTK-Empfänger über Bluetooth (SPP) oder USB-Kabel.
 * Liest NMEA (GGA, GST), meldet Positionen an die App und leitet NTRIP-Korrekturdaten (RTCM) an den Empfänger weiter.
 */
@CapacitorPlugin(
    name = "ExternalGnss",
    permissions = { @Permission(strings = { Manifest.permission.BLUETOOTH_CONNECT }, alias = "bluetooth") }
)
public class ExternalGnssPlugin extends Plugin {

    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final String USB_PERMISSION = "de.mtheile.aufmass.USB_PERMISSION";

    // Verbindung zum Empfänger
    private volatile BluetoothSocket btSocket;
    private volatile OutputStream btOut;
    private volatile UsbSerialPort usbPort;
    private volatile SerialInputOutputManager usbIo;
    private volatile String source = null; // "bluetooth" | "usb" | null
    private volatile String deviceName = "";
    private final StringBuilder lineBuf = new StringBuilder();

    // Letzte Werte
    private volatile String lastGga = null;
    private volatile double gstAcc = -1;
    private volatile long gstTime = 0;
    private volatile long lastFixTime = 0;

    // NTRIP
    private volatile boolean ntripWanted = false;
    private volatile Thread ntripThread;
    private volatile Socket ntripSocket;
    private volatile String ntripState = "aus";
    private volatile long ntripBytes = 0;

    // ---------- Bluetooth ----------

    private boolean needsBtPermission() {
        return Build.VERSION.SDK_INT >= 31 && getPermissionState("bluetooth") != PermissionState.GRANTED;
    }

    @PluginMethod
    public void listBluetooth(PluginCall call) {
        if (needsBtPermission()) { requestPermissionForAlias("bluetooth", call, "btPermCallback"); return; }
        doListBluetooth(call);
    }

    @PermissionCallback
    private void btPermCallback(PluginCall call) {
        if (needsBtPermission()) { call.reject("Bluetooth-Berechtigung wurde nicht erteilt"); return; }
        if ("connectBluetooth".equals(call.getMethodName())) doConnectBluetooth(call);
        else doListBluetooth(call);
    }

    @SuppressLint("MissingPermission")
    private void doListBluetooth(PluginCall call) {
        BluetoothAdapter adapter = btAdapter();
        if (adapter == null) { call.reject("Dieses Gerät hat kein Bluetooth"); return; }
        if (!adapter.isEnabled()) { call.reject("Bluetooth ist ausgeschaltet. Bitte in den Android-Einstellungen einschalten."); return; }
        JSArray arr = new JSArray();
        Set<BluetoothDevice> bonded = adapter.getBondedDevices();
        if (bonded != null) for (BluetoothDevice d : bonded) {
            JSObject o = new JSObject();
            o.put("name", d.getName() != null ? d.getName() : d.getAddress());
            o.put("address", d.getAddress());
            arr.put(o);
        }
        JSObject ret = new JSObject();
        ret.put("devices", arr);
        call.resolve(ret);
    }

    private BluetoothAdapter btAdapter() {
        BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return bm != null ? bm.getAdapter() : null;
    }

    @PluginMethod
    public void connectBluetooth(PluginCall call) {
        if (needsBtPermission()) { requestPermissionForAlias("bluetooth", call, "btPermCallback"); return; }
        doConnectBluetooth(call);
    }

    @SuppressLint("MissingPermission")
    private void doConnectBluetooth(PluginCall call) {
        final String address = call.getString("address");
        if (address == null) { call.reject("Kein Gerät gewählt"); return; }
        closeReceiver();
        new Thread(() -> {
            try {
                BluetoothAdapter adapter = btAdapter();
                if (adapter == null || !adapter.isEnabled()) throw new Exception("Bluetooth ist ausgeschaltet");
                adapter.cancelDiscovery();
                BluetoothDevice dev = adapter.getRemoteDevice(address);
                BluetoothSocket s;
                try {
                    s = dev.createRfcommSocketToServiceRecord(SPP_UUID);
                    s.connect();
                } catch (Exception first) {
                    // Manche Empfänger brauchen die unsichere Variante
                    s = dev.createInsecureRfcommSocketToServiceRecord(SPP_UUID);
                    s.connect();
                }
                btSocket = s;
                btOut = s.getOutputStream();
                source = "bluetooth";
                deviceName = dev.getName() != null ? dev.getName() : address;
                emitStatus(null);
                call.resolve();
                final InputStream in = s.getInputStream();
                final BluetoothSocket mine = s;
                byte[] buf = new byte[4096];
                int n;
                while (btSocket == mine && (n = in.read(buf)) > 0) onBytes(buf, n);
            } catch (Exception e) {
                if (source == null) call.reject("Verbindung fehlgeschlagen: " + e.getMessage());
                else if ("bluetooth".equals(source)) { closeReceiver(); emitStatus("Verbindung zum Empfänger verloren"); }
            }
        }).start();
    }

    // ---------- USB ----------

    @PluginMethod
    public void listUsb(PluginCall call) {
        UsbManager um = (UsbManager) getContext().getSystemService(Context.USB_SERVICE);
        List<UsbSerialDriver> drivers = UsbSerialProber.getDefaultProber().findAllDrivers(um);
        JSArray arr = new JSArray();
        for (UsbSerialDriver d : drivers) {
            UsbDevice dev = d.getDevice();
            JSObject o = new JSObject();
            String name = dev.getProductName();
            o.put("name", (name != null ? name : "USB-Gerät") + " (" + d.getClass().getSimpleName().replace("SerialDriver", "") + ")");
            o.put("deviceId", dev.getDeviceId());
            arr.put(o);
        }
        JSObject ret = new JSObject();
        ret.put("devices", arr);
        call.resolve(ret);
    }

    @PluginMethod
    public void connectUsb(PluginCall call) {
        final int deviceId = call.getInt("deviceId", -1);
        final int baud = call.getInt("baud", 115200);
        UsbManager um = (UsbManager) getContext().getSystemService(Context.USB_SERVICE);
        UsbSerialDriver driver = null;
        for (UsbSerialDriver d : UsbSerialProber.getDefaultProber().findAllDrivers(um)) {
            if (d.getDevice().getDeviceId() == deviceId) driver = d;
        }
        if (driver == null) { call.reject("USB-Gerät nicht gefunden. Kabel prüfen."); return; }
        final UsbSerialDriver drv = driver;
        if (!um.hasPermission(drv.getDevice())) {
            // Berechtigung anfragen, danach erneut verbinden
            BroadcastReceiver rec = new BroadcastReceiver() {
                @Override public void onReceive(Context c, Intent i) {
                    try { getContext().unregisterReceiver(this); } catch (Exception ignored) {}
                    if (um.hasPermission(drv.getDevice())) openUsb(call, um, drv, baud);
                    else call.reject("USB-Zugriff wurde nicht erlaubt");
                }
            };
            ContextCompat.registerReceiver(getContext(), rec, new IntentFilter(USB_PERMISSION), ContextCompat.RECEIVER_NOT_EXPORTED);
            Intent intent = new Intent(USB_PERMISSION).setPackage(getContext().getPackageName());
            int flags = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
            um.requestPermission(drv.getDevice(), PendingIntent.getBroadcast(getContext(), 0, intent, flags));
            return;
        }
        openUsb(call, um, drv, baud);
    }

    private void openUsb(PluginCall call, UsbManager um, UsbSerialDriver drv, int baud) {
        closeReceiver();
        try {
            UsbDeviceConnection conn = um.openDevice(drv.getDevice());
            if (conn == null) throw new Exception("Gerät lässt sich nicht öffnen");
            UsbSerialPort port = drv.getPorts().get(0);
            port.open(conn);
            port.setParameters(baud, 8, UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE);
            try { port.setDTR(true); port.setRTS(true); } catch (Exception ignored) {}
            usbPort = port;
            usbIo = new SerialInputOutputManager(port, new SerialInputOutputManager.Listener() {
                @Override public void onNewData(byte[] data) { onBytes(data, data.length); }
                @Override public void onRunError(Exception e) {
                    if ("usb".equals(source)) { closeReceiver(); emitStatus("USB-Verbindung getrennt"); }
                }
            });
            usbIo.start();
            source = "usb";
            String name = drv.getDevice().getProductName();
            deviceName = name != null ? name : "USB-Empfänger";
            emitStatus(null);
            call.resolve();
        } catch (Exception e) {
            closeReceiver();
            call.reject("USB-Verbindung fehlgeschlagen: " + e.getMessage());
        }
    }

    // ---------- Allgemein ----------

    @PluginMethod
    public void disconnect(PluginCall call) {
        stopNtripInternal();
        closeReceiver();
        emitStatus(null);
        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) { call.resolve(statusObj(null)); }

    private synchronized void closeReceiver() {
        source = null;
        try { if (usbIo != null) usbIo.stop(); } catch (Exception ignored) {}
        usbIo = null;
        try { if (usbPort != null) usbPort.close(); } catch (Exception ignored) {}
        usbPort = null;
        try { if (btSocket != null) btSocket.close(); } catch (Exception ignored) {}
        btSocket = null;
        btOut = null;
        synchronized (lineBuf) { lineBuf.setLength(0); }
    }

    private void writeToReceiver(byte[] data, int len) {
        try {
            OutputStream o = btOut;
            if (o != null) { o.write(data, 0, len); o.flush(); return; }
            UsbSerialPort p = usbPort;
            if (p != null) {
                byte[] copy = new byte[len];
                System.arraycopy(data, 0, copy, 0, len);
                p.write(copy, 2000);
            }
        } catch (Exception ignored) {}
    }

    private JSObject statusObj(String error) {
        JSObject s = new JSObject();
        s.put("connected", source != null);
        s.put("source", source);
        s.put("device", deviceName);
        s.put("ntrip", ntripState);
        s.put("ntripBytes", ntripBytes);
        s.put("lastFixAgeMs", lastFixTime > 0 ? System.currentTimeMillis() - lastFixTime : -1);
        if (error != null) s.put("error", error);
        return s;
    }

    private void emitStatus(String error) { notifyListeners("status", statusObj(error)); }

    // ---------- NMEA ----------

    private void onBytes(byte[] buf, int n) {
        synchronized (lineBuf) {
            for (int i = 0; i < n; i++) {
                char c = (char) (buf[i] & 0xFF);
                if (c == '\n' || c == '\r') {
                    if (lineBuf.length() > 0) { handleLine(lineBuf.toString()); lineBuf.setLength(0); }
                } else if (c == '$') {
                    lineBuf.setLength(0);
                    lineBuf.append(c);
                } else if (lineBuf.length() > 0 && lineBuf.length() < 200 && c >= 32 && c < 127) {
                    lineBuf.append(c);
                } else if (lineBuf.length() >= 200) {
                    lineBuf.setLength(0);
                }
            }
        }
    }

    private static boolean checksumOk(String s) {
        int star = s.lastIndexOf('*');
        if (star < 0 || star + 3 > s.length()) return false;
        int sum = 0;
        for (int i = 1; i < star; i++) sum ^= s.charAt(i);
        try { return sum == Integer.parseInt(s.substring(star + 1, star + 3), 16); } catch (Exception e) { return false; }
    }

    private void handleLine(String line) {
        if (!line.startsWith("$") || !checksumOk(line)) return;
        String body = line.substring(1, line.lastIndexOf('*'));
        String[] f = body.split(",", -1);
        if (f.length < 1 || f[0].length() < 5) return;
        String type = f[0].substring(f[0].length() - 3);
        try {
            if (type.equals("GGA")) handleGga(line, f);
            else if (type.equals("GST")) handleGst(f);
        } catch (Exception ignored) {}
    }

    private static double coord(String v, String hemi, int degDigits) {
        if (v.isEmpty()) return Double.NaN;
        double deg = Double.parseDouble(v.substring(0, degDigits));
        double min = Double.parseDouble(v.substring(degDigits));
        double r = deg + min / 60.0;
        if ("S".equals(hemi) || "W".equals(hemi)) r = -r;
        return r;
    }

    private void handleGst(String[] f) {
        // $xxGST,time,rms,smaj,smin,orient,latErr,lonErr,altErr
        if (f.length < 8 || f[6].isEmpty() || f[7].isEmpty()) return;
        double la = Double.parseDouble(f[6]), lo = Double.parseDouble(f[7]);
        gstAcc = Math.sqrt(la * la + lo * lo);
        gstTime = System.currentTimeMillis();
    }

    private void handleGga(String raw, String[] f) {
        // $xxGGA,time,lat,N,lon,E,quality,sats,hdop,alt,M,geoid,M,age,station
        if (f.length < 10) return;
        int q = f[6].isEmpty() ? 0 : Integer.parseInt(f[6]);
        if (q == 0) { emitNoFix(); return; }
        double lat = coord(f[2], f[3], 2), lon = coord(f[4], f[5], 3);
        if (Double.isNaN(lat) || Double.isNaN(lon)) return;
        lastGga = raw;
        lastFixTime = System.currentTimeMillis();
        int sats = f[7].isEmpty() ? 0 : Integer.parseInt(f[7]);
        double hdop = f[8].isEmpty() ? 9.9 : Double.parseDouble(f[8]);
        double alt = f[9].isEmpty() ? Double.NaN : Double.parseDouble(f[9]);
        double acc;
        if (gstAcc > 0 && System.currentTimeMillis() - gstTime < 3000) acc = gstAcc;
        else if (q == 4) acc = 0.03;
        else if (q == 5) acc = 0.5;
        else if (q == 2) acc = Math.max(0.5, hdop * 0.8);
        else acc = Math.max(1.0, hdop * 2.5);
        JSObject o = new JSObject();
        o.put("lat", lat);
        o.put("lon", lon);
        if (!Double.isNaN(alt)) o.put("alt", alt);
        o.put("acc", acc);
        o.put("quality", q);
        o.put("sats", sats);
        o.put("hdop", hdop);
        if (f.length > 13 && !f[13].isEmpty()) o.put("ageDiff", Double.parseDouble(f[13]));
        o.put("t", lastFixTime);
        notifyListeners("position", o);
    }

    private long lastNoFix = 0;
    private void emitNoFix() {
        long now = System.currentTimeMillis();
        if (now - lastNoFix < 2000) return;
        lastNoFix = now;
        JSObject o = new JSObject();
        o.put("quality", 0);
        notifyListeners("position", o);
    }

    // ---------- NTRIP ----------

    @PluginMethod
    public void startNtrip(PluginCall call) {
        final String host = call.getString("host", "");
        final int port = call.getInt("port", 2101);
        final String mount = call.getString("mountpoint", "");
        final String user = call.getString("user", "");
        final String pass = call.getString("password", "");
        if (host.isEmpty() || mount.isEmpty()) { call.reject("Server und Mountpoint angeben"); return; }
        stopNtripInternal();
        ntripWanted = true;
        ntripBytes = 0;
        Thread t = new Thread(() -> ntripLoop(host, port, mount, user, pass));
        ntripThread = t;
        t.start();
        call.resolve();
    }

    @PluginMethod
    public void stopNtrip(PluginCall call) {
        stopNtripInternal();
        emitStatus(null);
        call.resolve();
    }

    private void stopNtripInternal() {
        ntripWanted = false;
        try { if (ntripSocket != null) ntripSocket.close(); } catch (Exception ignored) {}
        ntripSocket = null;
        ntripState = "aus";
    }

    private void setNtrip(String state, String err) { ntripState = state; emitStatus(err); }

    private void ntripLoop(String host, int port, String mount, String user, String pass) {
        Thread me = Thread.currentThread();
        while (ntripWanted && ntripThread == me) {
            Socket s = null;
            try {
                setNtrip("verbinde", null);
                s = new Socket();
                s.connect(new InetSocketAddress(host, port), 15000);
                s.setSoTimeout(30000);
                ntripSocket = s;
                OutputStream out = s.getOutputStream();
                InputStream in = s.getInputStream();
                String auth = Base64.encodeToString((user + ":" + pass).getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
                String req = "GET /" + mount + " HTTP/1.0\r\n"
                    + "User-Agent: NTRIP AufmassApp/1.0\r\n"
                    + "Accept: */*\r\n"
                    + (user.isEmpty() ? "" : "Authorization: Basic " + auth + "\r\n")
                    + "Connection: close\r\n\r\n";
                out.write(req.getBytes(StandardCharsets.US_ASCII));
                if (lastGga != null) out.write((lastGga + "\r\n").getBytes(StandardCharsets.US_ASCII));
                out.flush();
                // Antwortkopf lesen
                StringBuilder head = new StringBuilder();
                int c;
                while ((c = in.read()) >= 0) {
                    head.append((char) c);
                    String h = head.toString();
                    if (h.endsWith("\r\n\r\n") || (h.startsWith("ICY 200") && h.endsWith("\r\n"))) break;
                    if (head.length() > 4000) break;
                }
                String h = head.toString();
                String first = h.split("\r\n", 2)[0];
                if (first.contains("401")) { setNtrip("fehler", "NTRIP: Benutzername oder Passwort falsch"); ntripWanted = false; break; }
                if (h.startsWith("SOURCETABLE") || first.contains("404")) { setNtrip("fehler", "NTRIP: Mountpoint nicht gefunden"); ntripWanted = false; break; }
                if (!first.contains("200")) throw new Exception("Server antwortet: " + first);
                setNtrip("verbunden", null);
                long lastGgaSent = System.currentTimeMillis();
                long lastStatus = 0;
                byte[] buf = new byte[4096];
                int n;
                while (ntripWanted && (n = in.read(buf)) > 0) {
                    writeToReceiver(buf, n);
                    ntripBytes += n;
                    long now = System.currentTimeMillis();
                    if (lastGga != null && now - lastGgaSent > 10000) {
                        out.write((lastGga + "\r\n").getBytes(StandardCharsets.US_ASCII));
                        out.flush();
                        lastGgaSent = now;
                    }
                    if (now - lastStatus > 2000) { emitStatus(null); lastStatus = now; }
                }
                if (ntripWanted) throw new Exception("Verbindung beendet");
            } catch (Exception e) {
                if (ntripWanted) setNtrip("getrennt", "NTRIP: " + e.getMessage() + " (neuer Versuch in 5 s)");
            } finally {
                try { if (s != null) s.close(); } catch (Exception ignored) {}
            }
            if (!ntripWanted) break;
            try { Thread.sleep(5000); } catch (InterruptedException ie) { break; }
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopNtripInternal();
        closeReceiver();
    }
}
