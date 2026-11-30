package io.f1racecontrol.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;

@Entity
@Table(name = "sync_audit_log")
public class SyncAuditLogEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "session_key", nullable = false)
    private int sessionKey;

    @Column(nullable = false, length = 40)
    private String status;

    @Column(nullable = false)
    private int drivers;

    @Column(nullable = false)
    private int laps;

    @Column(nullable = false)
    private int stints;

    @Column(name = "duration_ms", nullable = false)
    private double durationMs;

    @Column(name = "synced_at", nullable = false)
    private OffsetDateTime syncedAt = OffsetDateTime.now();

    public Long getId() { return id; }
    public int getSessionKey() { return sessionKey; }
    public void setSessionKey(int sessionKey) { this.sessionKey = sessionKey; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getDrivers() { return drivers; }
    public void setDrivers(int drivers) { this.drivers = drivers; }
    public int getLaps() { return laps; }
    public void setLaps(int laps) { this.laps = laps; }
    public int getStints() { return stints; }
    public void setStints(int stints) { this.stints = stints; }
    public double getDurationMs() { return durationMs; }
    public void setDurationMs(double durationMs) { this.durationMs = durationMs; }
    public OffsetDateTime getSyncedAt() { return syncedAt; }
    public void setSyncedAt(OffsetDateTime syncedAt) { this.syncedAt = syncedAt; }
}
