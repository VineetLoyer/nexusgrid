package io.nexusgrid;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class TelemetryEventTest {
    @Test void validatesImmutableIdentityAndBounds() {
        var e=new TelemetryEvent("r-node01-1-cpu_pct","r","node01",1,"2026-06-10T12:00:05Z","cpu_pct",72.4,1);
        assertDoesNotThrow(e::validate);
        assertThrows(IllegalArgumentException.class,()->new TelemetryEvent("wrong","r","node01",1,e.observedAt(),"cpu_pct",72.4,1).validate());
        assertThrows(IllegalArgumentException.class,()->TelemetryEvent.parse("{\"schemaVersion\":1}",new ObjectMapper()));
    }
}
