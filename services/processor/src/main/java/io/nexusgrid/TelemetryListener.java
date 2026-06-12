package io.nexusgrid;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.micrometer.core.instrument.MeterRegistry;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

@Component
public class TelemetryListener {
    private final PersistenceService persistence;
    private final ObjectMapper mapper;
    private final MeterRegistry metrics;
    public TelemetryListener(PersistenceService persistence,ObjectMapper mapper,MeterRegistry metrics) {this.persistence=persistence;this.mapper=mapper;this.metrics=metrics;}

    @KafkaListener(topics="telemetry.raw")
    public void receive(ConsumerRecord<String,String> record,Acknowledgment ack) {
        TelemetryEvent event;
        try { event=TelemetryEvent.parse(record.value(),mapper); }
        catch (IllegalArgumentException error) {
            persistence.quarantine(location(record),null,record.value(),"contract_invalid");
            metrics.counter("nexusgrid.processor.events","outcome","quarantined").increment();
            ack.acknowledge(); return;
        }
        try {
            boolean accepted=persistence.accept(event); // Spring proxy has committed on return.
            metrics.counter("nexusgrid.processor.events","outcome",accepted?"accepted":"duplicate").increment();
        } catch (PersistenceService.IdentityConflict error) {
            persistence.quarantine(location(record),event.eventId(),record.value(),"identity_conflict");
            metrics.counter("nexusgrid.processor.events","outcome","conflict").increment();
        }
        ack.acknowledge();
    }
    @KafkaListener(topics="telemetry.quarantine",groupId="nexusgrid-quarantine-v1",concurrency="1")
    public void quarantined(ConsumerRecord<String,String> record,Acknowledgment ack) {
        persistence.quarantine(location(record),null,record.value(),"gateway_rejection");ack.acknowledge();
    }
    private String location(ConsumerRecord<?,?> r) {return r.topic()+":"+r.partition()+":"+r.offset();}
}
