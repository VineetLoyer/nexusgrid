package io.nexusgrid;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.util.backoff.FixedBackOff;

@SpringBootApplication
public class ProcessorApplication {
    public static void main(String[] args) { SpringApplication.run(ProcessorApplication.class, args); }

    @Bean
    DefaultErrorHandler errorHandler() {
        // Transient persistence failures remain at their partition position.
        // Contract failures are quarantined by the listener and never reach this handler.
        var handler = new DefaultErrorHandler(new FixedBackOff(1000, FixedBackOff.UNLIMITED_ATTEMPTS));
        handler.setCommitRecovered(false);
        return handler;
    }
}
