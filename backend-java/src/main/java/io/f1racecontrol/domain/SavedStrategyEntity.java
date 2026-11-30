package io.f1racecontrol.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;

@Entity
@Table(name = "saved_strategies")
public class SavedStrategyEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "owner_username", nullable = false, length = 80)
    private String ownerUsername;

    @Column(name = "session_key", nullable = false)
    private int sessionKey;

    @Column(name = "driver_number", nullable = false)
    private int driverNumber;

    @Column(nullable = false, length = 140)
    private String title;

    @Column(name = "stint_plan_json", nullable = false, columnDefinition = "TEXT")
    private String stintPlanJson;

    @Column(name = "total_race_time_sec", nullable = false)
    private double totalRaceTimeSec;

    @Column(name = "undercut_delta_sec", nullable = false)
    private double undercutDeltaSec;

    @Column(columnDefinition = "TEXT")
    private String notes;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt = OffsetDateTime.now();

    public Long getId() { return id; }
    public String getOwnerUsername() { return ownerUsername; }
    public void setOwnerUsername(String ownerUsername) { this.ownerUsername = ownerUsername; }
    public int getSessionKey() { return sessionKey; }
    public void setSessionKey(int sessionKey) { this.sessionKey = sessionKey; }
    public int getDriverNumber() { return driverNumber; }
    public void setDriverNumber(int driverNumber) { this.driverNumber = driverNumber; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getStintPlanJson() { return stintPlanJson; }
    public void setStintPlanJson(String stintPlanJson) { this.stintPlanJson = stintPlanJson; }
    public double getTotalRaceTimeSec() { return totalRaceTimeSec; }
    public void setTotalRaceTimeSec(double totalRaceTimeSec) { this.totalRaceTimeSec = totalRaceTimeSec; }
    public double getUndercutDeltaSec() { return undercutDeltaSec; }
    public void setUndercutDeltaSec(double undercutDeltaSec) { this.undercutDeltaSec = undercutDeltaSec; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
}
