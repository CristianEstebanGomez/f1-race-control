package io.f1racecontrol.repo;

import io.f1racecontrol.domain.StewardNoteEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface StewardNoteRepository extends JpaRepository<StewardNoteEntity, Long> {
    List<StewardNoteEntity> findBySessionKeyOrderByCreatedAtDesc(int sessionKey);
}
