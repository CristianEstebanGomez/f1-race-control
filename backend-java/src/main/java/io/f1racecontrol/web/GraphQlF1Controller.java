package io.f1racecontrol.web;

import io.f1racecontrol.client.F1EngineClient;
import io.f1racecontrol.dto.ApiDtos.SavedStrategyView;
import io.f1racecontrol.dto.EngineDtos.DriverInfo;
import io.f1racecontrol.dto.EngineDtos.RaceControlEvent;
import io.f1racecontrol.dto.EngineDtos.SessionSummary;
import io.f1racecontrol.dto.EngineDtos.StintsResponse;
import io.f1racecontrol.dto.EngineDtos.TimingSnapshotResponse;
import io.f1racecontrol.service.StrategyService;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.graphql.data.method.annotation.Argument;
import org.springframework.graphql.data.method.annotation.BatchMapping;
import org.springframework.graphql.data.method.annotation.QueryMapping;
import org.springframework.stereotype.Controller;

@Controller
public class GraphQlF1Controller {

    private final F1EngineClient engineClient;
    private final StrategyService strategyService;

    public GraphQlF1Controller(F1EngineClient engineClient, StrategyService strategyService) {
        this.engineClient = engineClient;
        this.strategyService = strategyService;
    }

    @QueryMapping
    public List<SessionSummary> sessions() {
        return engineClient.listSessions();
    }

    @QueryMapping
    public TimingSnapshotResponse timingSnapshot(@Argument int sessionKey, @Argument int lap) {
        return engineClient.getTiming(sessionKey, lap);
    }

    @QueryMapping
    public StintsResponse stints(@Argument int sessionKey) {
        return engineClient.getStints(sessionKey);
    }

    @QueryMapping
    public List<RaceControlEvent> raceControl(@Argument int sessionKey) {
        return engineClient.getRaceControl(sessionKey);
    }

    @QueryMapping
    public List<SavedStrategyView> savedStrategies(@Argument Integer sessionKey) {
        return strategyService.listStrategies(sessionKey);
    }

    @BatchMapping(typeName = "SessionSummary", field = "drivers")
    public Map<SessionSummary, List<DriverInfo>> drivers(List<SessionSummary> sessions) {
        Map<SessionSummary, List<DriverInfo>> result = new HashMap<>();
        for (SessionSummary s : sessions) {
            try {
                result.put(s, engineClient.getDrivers(s.sessionKey()));
            } catch (Exception ignored) {
                result.put(s, List.of());
            }
        }
        return result;
    }
}
