package io.f1racecontrol.web;

import io.f1racecontrol.client.F1EngineClient;
import io.f1racecontrol.domain.SyncAuditLogEntity;
import io.f1racecontrol.dto.ApiDtos.CreateStewardNoteRequest;
import io.f1racecontrol.dto.ApiDtos.RaceEngineerInput;
import io.f1racecontrol.dto.ApiDtos.SaveStrategyRequest;
import io.f1racecontrol.dto.ApiDtos.SavedStrategyView;
import io.f1racecontrol.dto.ApiDtos.StewardNoteView;
import io.f1racecontrol.dto.ApiDtos.StrategySimulationInput;
import io.f1racecontrol.dto.ApiDtos.SyncAuditView;
import io.f1racecontrol.dto.EngineDtos.RaceEngineerResponse;
import io.f1racecontrol.dto.EngineDtos.SessionSyncResponse;
import io.f1racecontrol.dto.EngineDtos.StrategySimulationResponse;
import io.f1racecontrol.repo.SyncAuditLogRepository;
import io.f1racecontrol.service.StrategyService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
public class StrategyController {

    private final F1EngineClient engineClient;
    private final StrategyService strategyService;
    private final SyncAuditLogRepository syncAuditRepo;

    public StrategyController(
            F1EngineClient engineClient,
            StrategyService strategyService,
            SyncAuditLogRepository syncAuditRepo
    ) {
        this.engineClient = engineClient;
        this.strategyService = strategyService;
        this.syncAuditRepo = syncAuditRepo;
    }

    @PostMapping("/strategy/simulate")
    public StrategySimulationResponse simulate(@Valid @RequestBody StrategySimulationInput input) {
        return engineClient.simulateStrategy(input);
    }

    @PostMapping("/ai/race-engineer")
    public RaceEngineerResponse adviseRaceEngineer(
            @Valid @RequestBody RaceEngineerInput input,
            @RequestHeader(value = "X-OpenRouter-Key", required = false) String openRouterKey
    ) {
        return engineClient.adviseRaceEngineer(input, openRouterKey);
    }

    @GetMapping("/strategies")
    public List<SavedStrategyView> listStrategies(@RequestParam(required = false) Integer sessionKey) {
        return strategyService.listStrategies(sessionKey);
    }

    @PostMapping("/strategies")
    @PreAuthorize("isAuthenticated()")
    public SavedStrategyView saveStrategy(Authentication auth, @Valid @RequestBody SaveStrategyRequest req) {
        return strategyService.saveStrategy(auth.getName(), req);
    }

    @DeleteMapping("/strategies/{id}")
    @PreAuthorize("isAuthenticated()")
    public void deleteStrategy(Authentication auth, @PathVariable Long id) {
        strategyService.deleteStrategy(auth.getName(), id);
    }

    @GetMapping("/steward-notes")
    public List<StewardNoteView> listNotes(@RequestParam(defaultValue = "9472") int sessionKey) {
        return strategyService.listNotes(sessionKey);
    }

    @PostMapping("/steward-notes")
    @PreAuthorize("isAuthenticated()")
    public StewardNoteView createNote(Authentication auth, @Valid @RequestBody CreateStewardNoteRequest req) {
        return strategyService.createNote(auth.getName(), req);
    }

    @PostMapping("/ingest/session/{sessionKey}")
    public SessionSyncResponse syncSession(@PathVariable int sessionKey) {
        SessionSyncResponse res = engineClient.syncSession(sessionKey);
        SyncAuditLogEntity log = new SyncAuditLogEntity();
        log.setSessionKey(res.sessionKey());
        log.setStatus(res.status());
        log.setDrivers(res.drivers());
        log.setLaps(res.laps());
        log.setStints(res.stints());
        log.setDurationMs(res.durationMs());
        syncAuditRepo.save(log);
        return res;
    }

    @GetMapping("/ingest/logs")
    public List<SyncAuditView> syncLogs() {
        return syncAuditRepo.findTop15ByOrderBySyncedAtDesc().stream()
                .map(r -> new SyncAuditView(
                        r.getId(), r.getSessionKey(), r.getStatus(), r.getDrivers(), r.getLaps(), r.getStints(), r.getDurationMs(), r.getSyncedAt()
                ))
                .toList();
    }
}
