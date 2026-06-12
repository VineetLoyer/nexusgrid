package io.nexusgrid;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import static org.junit.jupiter.api.Assertions.*;
@Testcontainers(disabledWithoutDocker=true)
class PersistenceIntegrationTest {
    @Container static PostgreSQLContainer<?> postgres=new PostgreSQLContainer<>("postgres:16.8-alpine");
    @Test void duplicateLateArrivalAndRollbackUseRealConstraints() {
        var ds=new DriverManagerDataSource(postgres.getJdbcUrl(),postgres.getUsername(),postgres.getPassword());
        var jdbc=new JdbcTemplate(ds);
        jdbc.execute("CREATE TABLE IF NOT EXISTS telemetry_event(event_id text PRIMARY KEY,run_id text,node_id text,sequence bigint,metric text,observed_at timestamptz,value float8,schema_version int)");
        jdbc.execute("CREATE TABLE IF NOT EXISTS node_metric_latest(run_id text,node_id text,metric text,sequence bigint,observed_at timestamptz,value float8,PRIMARY KEY(run_id,node_id,metric))");
        var tx=new TransactionTemplate(new DataSourceTransactionManager(ds));var service=new PersistenceService(jdbc);
        var newer=new TelemetryEvent("r-node01-2-cpu_pct","r","node01",2,"2026-06-10T12:00:10Z","cpu_pct",72,1);
        tx.execute(s->service.accept(newer));tx.execute(s->service.accept(newer));
        var older=new TelemetryEvent("r-node01-1-cpu_pct","r","node01",1,"2026-06-10T12:00:05Z","cpu_pct",50,1);
        tx.execute(s->service.accept(older));assertEquals(2,jdbc.queryForObject("SELECT count(*) FROM telemetry_event",Integer.class));assertEquals(2,jdbc.queryForObject("SELECT sequence FROM node_metric_latest",Integer.class));
        var fault=new TelemetryEvent("r-node01-3-cpu_pct","r","node01",3,"2026-06-10T12:00:15Z","cpu_pct",80,1);
        assertThrows(IllegalStateException.class,()->tx.execute(s->{service.acceptWithGate(fault,true);return null;}));
        assertEquals(2,jdbc.queryForObject("SELECT count(*) FROM telemetry_event",Integer.class));
    }
}
