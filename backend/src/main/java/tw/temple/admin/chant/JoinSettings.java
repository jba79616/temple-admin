package tw.temple.admin.chant;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

/** 段間接法，chant_templates 與 chant_programs 共用。預設「間隔 2 秒，淡入淡出 0.5 秒」；交叉淡化 1.5 秒。 */
@Embeddable
public class JoinSettings {

    public static final int MAX_MS = 10_000;

    @Enumerated(EnumType.STRING)
    @Column(name = "join_mode", nullable = false, length = 10)
    private JoinMode mode = JoinMode.GAP;

    @Column(name = "gap_ms", nullable = false)
    private int gapMs = 2000;

    @Column(name = "fade_ms", nullable = false)
    private int fadeMs = 500;

    @Column(name = "crossfade_ms", nullable = false)
    private int crossfadeMs = 1500;

    protected JoinSettings() {
    }

    public JoinSettings(JoinMode mode, int gapMs, int fadeMs, int crossfadeMs) {
        this.mode = mode;
        this.gapMs = gapMs;
        this.fadeMs = fadeMs;
        this.crossfadeMs = crossfadeMs;
    }

    public static JoinSettings defaults() {
        return new JoinSettings();
    }

    public JoinSettings copy() {
        return new JoinSettings(mode, gapMs, fadeMs, crossfadeMs);
    }

    public AudioCommands.Join toJoin() {
        return new AudioCommands.Join(mode, gapMs, fadeMs, crossfadeMs);
    }

    public JoinMode getMode() {
        return mode;
    }

    public int getGapMs() {
        return gapMs;
    }

    public int getFadeMs() {
        return fadeMs;
    }

    public int getCrossfadeMs() {
        return crossfadeMs;
    }

    @Override
    public boolean equals(Object o) {
        return o instanceof JoinSettings j && j.mode == mode && j.gapMs == gapMs && j.fadeMs == fadeMs && j.crossfadeMs == crossfadeMs;
    }

    @Override
    public int hashCode() {
        return java.util.Objects.hash(mode, gapMs, fadeMs, crossfadeMs);
    }
}
