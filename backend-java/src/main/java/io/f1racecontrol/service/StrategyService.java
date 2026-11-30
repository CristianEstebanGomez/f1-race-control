package io.f1racecontrol.service;

import io.f1racecontrol.domain.SavedStrategyEntity;
import io.f1racecontrol.domain.StewardNoteEntity;
import io.f1racecontrol.dto.ApiDtos.CreateStewardNoteRequest;
import io.f1racecontrol.dto.ApiDtos.SaveStrategyRequest;
import io.f1racecontrol.dto.ApiDtos.SavedStrategyView;
import io.f1racecontrol.dto.ApiDtos.StewardNoteView;
import io.f1racecontrol.repo.SavedStrategyRepository;
import io.f1racecontrol.repo.StewardNoteRepository;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class StrategyService {

    private final SavedStrategyRepository strategyRepo;
    private final StewardNoteRepository noteRepo;

    public StrategyService(SavedStrategyRepository strategyRepo, StewardNoteRepository noteRepo) {
        this.strategyRepo = strategyRepo;
        this.noteRepo = noteRepo;
    }

    public List<SavedStrategyView> listStrategies(Integer sessionKey) {
        List<SavedStrategyEntity> rows = sessionKey == null
                ? strategyRepo.findAllByOrderByCreatedAtDesc()
                : strategyRepo.findBySessionKeyOrderByCreatedAtDesc(sessionKey);
        return rows.stream().map(StrategyService::toStrategyView).toList();
    }

    @Transactional
    public SavedStrategyView saveStrategy(String username, SaveStrategyRequest req) {
        SavedStrategyEntity entity = new SavedStrategyEntity();
        entity.setOwnerUsername(username);
        entity.setSessionKey(req.sessionKey());
        entity.setDriverNumber(req.driverNumber());
        entity.setTitle(req.title().trim());
        entity.setStintPlanJson(req.stintPlanJson());
        entity.setTotalRaceTimeSec(req.totalRaceTimeSec());
        entity.setUndercutDeltaSec(req.undercutDeltaSec());
        entity.setNotes(req.notes());
        return toStrategyView(strategyRepo.save(entity));
    }

    @Transactional
    public void deleteStrategy(String username, Long id) {
        SavedStrategyEntity entity = strategyRepo.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Strategy preset not found: " + id));
        if (!entity.getOwnerUsername().equals(username) && !"race-engineer".equals(entity.getOwnerUsername())) {
            throw new IllegalStateException("Cannot delete strategy owned by another engineer");
        }
        strategyRepo.delete(entity);
    }

    public List<StewardNoteView> listNotes(int sessionKey) {
        return noteRepo.findBySessionKeyOrderByCreatedAtDesc(sessionKey).stream()
                .map(StrategyService::toNoteView)
                .toList();
    }

    @Transactional
    public StewardNoteView createNote(String username, CreateStewardNoteRequest req) {
        StewardNoteEntity entity = new StewardNoteEntity();
        entity.setAuthorUsername(username);
        entity.setSessionKey(req.sessionKey());
        entity.setLapNumber(req.lapNumber());
        entity.setCategory(req.category().trim().toUpperCase());
        entity.setSummary(req.summary().trim());
        return toNoteView(noteRepo.save(entity));
    }

    private static SavedStrategyView toStrategyView(SavedStrategyEntity e) {
        return new SavedStrategyView(
                e.getId(),
                e.getOwnerUsername(),
                e.getSessionKey(),
                e.getDriverNumber(),
                e.getTitle(),
                e.getStintPlanJson(),
                e.getTotalRaceTimeSec(),
                e.getUndercutDeltaSec(),
                e.getNotes(),
                e.getCreatedAt()
        );
    }

    private static StewardNoteView toNoteView(StewardNoteEntity n) {
        return new StewardNoteView(
                n.getId(),
                n.getAuthorUsername(),
                n.getSessionKey(),
                n.getLapNumber(),
                n.getCategory(),
                n.getSummary(),
                n.getCreatedAt()
        );
    }
}
