package io.nexusgrid;

import java.sql.Timestamp;
import java.time.Instant;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PersistenceService {
    private final JdbcTemplate jdbc;
    public PersistenceService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public static class IdentityConflict extends RuntimeException {
        IdentityConflict() { super("Immutable identity conflict"); }
    }

    @Transactional
    public boolean accept(TelemetryEvent e) { return acceptWithGate(e, false); }

    // The fault parameter is only called directly by integration tests.
    boolean acceptWithGate(TelemetryEvent e, boolean failAfterHistory) {
        e.validate();
        int inserted = jdbc.update("""
            INSERT INTO telemetry_event(event_id,run_id,node_id,sequence,metric,observed_at,value,schema_version)
            VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(event_id) DO NOTHING
            """, e.eventId(),e.runId(),e.nodeId(),e.sequence(),e.metric(),Timestamp.from(Instant.parse(e.observedAt())),e.value(),e.schemaVersion());
        if (inserted==0) {
            var equal = jdbc.queryForObject("""
                SELECT run_id=? AND node_id=? AND sequence=? AND metric=? AND observed_at=? AND value=? AND schema_version=? FROM telemetry_event WHERE event_id=?
                """,Boolean.class,e.runId(),e.nodeId(),e.sequence(),e.metric(),Timestamp.from(Instant.parse(e.observedAt())),e.value(),e.schemaVersion(),e.eventId());
            if (!Boolean.TRUE.equals(equal)) throw new IdentityConflict();
            return false;
        }
        if (failAfterHistory) throw new IllegalStateException("transaction fault gate");
        jdbc.update("""
            INSERT INTO node_metric_latest(run_id,node_id,metric,sequence,observed_at,value) VALUES(?,?,?,?,?,?)
            ON CONFLICT(run_id,node_id,metric) DO UPDATE SET sequence=EXCLUDED.sequence,observed_at=EXCLUDED.observed_at,value=EXCLUDED.value
            WHERE EXCLUDED.sequence>node_metric_latest.sequence
            """,e.runId(),e.nodeId(),e.metric(),e.sequence(),Timestamp.from(Instant.parse(e.observedAt())),e.value());
        return true;
    }

    @Transactional
    public void quarantine(String source, String eventId, String payload, String reason) {
        jdbc.update("INSERT INTO quarantine(source,event_id,reason,payload) VALUES(?,?,?,?)",source,eventId,reason,payload == null ? "null" : payload.substring(0,Math.min(payload.length(),4096)));
    }
}
