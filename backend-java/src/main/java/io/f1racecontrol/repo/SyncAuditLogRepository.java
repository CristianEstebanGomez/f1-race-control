package io.f1racecontrol.repo;

import io.f1racecontrol.domain.SyncAuditLogEntity;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SyncAuditLogRepository extends JpaRepository<SyncAuditLogEntity, Long> {
    List<SyncAuditLogEntity> findTop15ByOrderBySyncedAtDesc();
}
