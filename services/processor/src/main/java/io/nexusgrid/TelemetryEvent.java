package io.nexusgrid;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.Set;

public record TelemetryEvent(String eventId, String runId, String nodeId, long sequence,
                             String observedAt, String metric, double value, int schemaVersion) {
    private static final Set<String> FIELDS = Set.of("eventId","runId","nodeId","sequence","observedAt","metric","value","schemaVersion");
    public static TelemetryEvent parse(String payload, ObjectMapper mapper) {
        try {
            if (payload.length() > 4096) throw new IllegalArgumentException("Payload too large");
            JsonNode node = mapper.readTree(payload);
            if (!node.isObject() || node.size()!=8 || !FIELDS.stream().allMatch(node::hasNonNull)) throw new IllegalArgumentException("Invalid envelope");
            if (!node.get("sequence").isIntegralNumber() || !node.get("value").isNumber() || !node.get("schemaVersion").isIntegralNumber()) throw new IllegalArgumentException("Invalid field types");
            for (String field : Set.of("eventId","runId","nodeId","observedAt","metric")) if (!node.get(field).isTextual()) throw new IllegalArgumentException("Text field required");
            var event = mapper.treeToValue(node, TelemetryEvent.class);
            event.validate(); return event;
        } catch (Exception error) { throw new IllegalArgumentException("Invalid telemetry contract", error); }
    }
    public void validate() {
        if (!runId.matches("[a-zA-Z0-9_-]{1,48}") || !nodeId.matches("node(0[1-9]|1[0-9]|20)") || sequence<0 || sequence>9007199254740991L || schemaVersion!=1) throw new IllegalArgumentException("Invalid identity");
        if (!eventId.equals(runId+"-"+nodeId+"-"+sequence+"-"+metric)) throw new IllegalArgumentException("Identity mismatch");
        if (!Set.of("cpu_pct","memory_pct","network_bytes_sec").contains(metric) || !Double.isFinite(value) || value<0 || (!metric.equals("network_bytes_sec") && value>100)) throw new IllegalArgumentException("Invalid metric");
        if (!observedAt.endsWith("Z")) throw new IllegalArgumentException("UTC required");
        Instant.parse(observedAt);
    }
}
