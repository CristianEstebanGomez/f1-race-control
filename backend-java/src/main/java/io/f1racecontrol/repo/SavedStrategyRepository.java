package io.f1racecontrol.repo;

import io.f1racecontrol.domain.SavedStrategyEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SavedStrategyRepository extends JpaRepository<SavedStrategyEntity, Long> {
    List<SavedStrategyEntity> findBySessionKeyOrderByCreatedAtDesc(int sessionKey);
    List<SavedStrategyEntity> findAllByOrderByCreatedAtDesc();
}
