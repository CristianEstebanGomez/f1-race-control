package io.f1racecontrol.web;

import io.f1racecontrol.client.F1EngineClient;
import io.f1racecontrol.dto.EngineDtos.DriverInfo;
import io.f1racecontrol.dto.EngineDtos.RaceControlEvent;
import io.f1racecontrol.dto.EngineDtos.SessionSummary;
import io.f1racecontrol.dto.EngineDtos.StintsResponse;
import io.f1racecontrol.dto.EngineDtos.TelemetryOverlayResponse;
import io.f1racecontrol.dto.EngineDtos.TimingSnapshotResponse;
import io.f1racecontrol.dto.EngineDtos.TrackGeometry;
import io.f1racecontrol.dto.EngineDtos.WeatherPoint;
import java.io.IOException;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/v1")
public class SessionController {

    private final F1EngineClient engineClient;
    private final ScheduledExecutorService replayExecutor = Executors.newScheduledThreadPool(2);

    public SessionController(F1EngineClient engineClient) {
        this.engineClient = engineClient;
    }

    @GetMapping("/sessions")
    public List<SessionSummary> listSessions() {
        return engineClient.listSessions();
    }

    @GetMapping("/sessions/{sessionKey}/drivers")
    public List<DriverInfo> getDrivers(@PathVariable int sessionKey) {
        return engineClient.getDrivers(sessionKey);
    }

    @GetMapping("/sessions/{sessionKey}/track")
    public TrackGeometry getTrack(@PathVariable int sessionKey) {
        return engineClient.getTrack(sessionKey);
    }

    @GetMapping("/sessions/{sessionKey}/timing")
    public TimingSnapshotResponse getTiming(
            @PathVariable int sessionKey,
            @RequestParam(defaultValue = "15") int lap
    ) {
        return engineClient.getTiming(sessionKey, lap);
    }

    @GetMapping("/sessions/{sessionKey}/telemetry")
    public TelemetryOverlayResponse getTelemetry(
            @PathVariable int sessionKey,
            @RequestParam(defaultValue = "1") int driverA,
            @RequestParam(defaultValue = "16") int driverB,
            @RequestParam(defaultValue = "5") int lap
    ) {
        return engineClient.getTelemetry(sessionKey, driverA, driverB, lap);
    }

    @GetMapping("/sessions/{sessionKey}/stints")
    public StintsResponse getStints(@PathVariable int sessionKey) {
        return engineClient.getStints(sessionKey);
    }

    @GetMapping("/sessions/{sessionKey}/race-control")
    public List<RaceControlEvent> getRaceControl(@PathVariable int sessionKey) {
        return engineClient.getRaceControl(sessionKey);
    }

    @GetMapping("/sessions/{sessionKey}/weather")
    public List<WeatherPoint> getWeather(@PathVariable int sessionKey) {
        return engineClient.getWeather(sessionKey);
    }

    @GetMapping(value = "/sessions/{sessionKey}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamRaceReplay(
            @PathVariable int sessionKey,
            @RequestParam(defaultValue = "1") int startLap,
            @RequestParam(defaultValue = "5") int speed
    ) {
        int clampedSpeed = Math.max(1, Math.min(speed, 20));
        long periodMs = Math.max(250L, 2000L / clampedSpeed);
        SseEmitter emitter = new SseEmitter(0L);

        final int[] currentLap = {Math.max(1, startLap)};
        var task = replayExecutor.scheduleAtFixedRate(() -> {
            try {
                TimingSnapshotResponse snap = engineClient.getTiming(sessionKey, currentLap[0]);
                emitter.send(SseEmitter.event()
                        .name("lap-timing")
                        .data(snap, MediaType.APPLICATION_JSON));
                if (currentLap[0] >= snap.totalLaps()) {
                    emitter.complete();
                } else {
                    currentLap[0]++;
                }
            } catch (IOException | IllegalStateException ex) {
                emitter.complete();
            } catch (Exception ex) {
                emitter.complete();
            }
        }, 0, periodMs, TimeUnit.MILLISECONDS);

        emitter.onCompletion(() -> task.cancel(true));
        emitter.onTimeout(() -> {
            task.cancel(true);
            emitter.complete();
        });
        emitter.onError(ex -> task.cancel(true));
        return emitter;
    }

    @GetMapping("/export/timing.csv")
    public ResponseEntity<byte[]> exportTimingCsv(
            @RequestParam(defaultValue = "9472") int sessionKey,
            @RequestParam(defaultValue = "57") int lap
    ) {
        byte[] csv = engineClient.exportTimingCsv(sessionKey, lap);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"f1_timing_" + sessionKey + "_lap" + lap + ".csv\"")
                .contentType(MediaType.parseMediaType("text/csv; charset=utf-8"))
                .body(csv);
    }
}
