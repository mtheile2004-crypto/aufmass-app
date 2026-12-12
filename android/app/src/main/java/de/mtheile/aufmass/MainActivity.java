package de.mtheile.aufmass;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppToolsPlugin.class);
        registerPlugin(ExternalGnssPlugin.class);
        registerPlugin(PhoneGnssPlugin.class);
        registerPlugin(ArMeasurePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
