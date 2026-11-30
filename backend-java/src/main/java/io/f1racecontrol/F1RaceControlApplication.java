package io.f1racecontrol;

import io.f1racecontrol.config.AppProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

@SpringBootApplication
@EnableConfigurationProperties(AppProperties.class)
public class F1RaceControlApplication {

    public static void main(String[] args) {
        SpringApplication.run(F1RaceControlApplication.class, args);
    }
}
