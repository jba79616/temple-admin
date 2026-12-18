package tw.temple.admin.print;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class StrokeOrderTest {

    private static int strokes(String ch) {
        return StrokeOrder.strokes(ch.codePointAt(0));
    }

    @Test
    void readsTotalStrokesFromUnihan() {
        assertThat(StrokeOrder.unicodeVersion()).isEqualTo("18.0.0");
        assertThat(strokes("一")).isEqualTo(1);
        assertThat(strokes("王")).isEqualTo(4);
        assertThat(strokes("林")).isEqualTo(8);
        assertThat(strokes("張")).isEqualTo(11);
        assertThat(strokes("黃")).isEqualTo(12);
        assertThat(strokes("歐")).isEqualTo(15);
        assertThat(strokes("陽")).as("台灣算法，阝三畫").isEqualTo(12);
        assertThat(strokes("龘")).isEqualTo(48);
        assertThat(strokes("𠀋")).as("擴充 B 區也查得到").isPositive().isLessThan(StrokeOrder.UNKNOWN);
        assertThat(strokes("\uE000")).as("造字區沒有筆畫").isEqualTo(StrokeOrder.UNKNOWN);
        assertThat(strokes("A")).isEqualTo(StrokeOrder.UNKNOWN);
    }

    @Test
    void treatsKnownCompoundSurnamesAsOneSurname() {
        assertThat(StrokeOrder.surname("歐陽娜娜")).isEqualTo("歐陽");
        assertThat(StrokeOrder.surname("張簡美")).isEqualTo("張簡");
        assertThat(StrokeOrder.surname("歐陽")).as("兩個字的姓名照單姓").isEqualTo("歐");
        assertThat(StrokeOrder.surname("王　小")).isEqualTo("王");
        assertThat(StrokeOrder.surname("")).isEmpty();
    }

    @Test
    void sortsBySurnameStrokesThenSurnameThenGivenNameStrokes() {
        List<String> names = new ArrayList<>(List.of("歐陽娜娜", "王小明", "John", "張簡美", "林大", "王小", "黃一", "\uE000先生", "丁一",
            "王大明", "方正", "張三", "王\uE000", "王龘"));
        names.sort(StrokeOrder.NAMES);
        assertThat(names).containsExactly(
            "丁一",        // 2 畫
            "方正",        // 方、王都 4 畫，不同的姓比碼位（基本區碼位是部首順序：方部在玉部前），同姓排在一起
            "王大明",      // 大、小都 3 畫，同筆畫比碼位
            "王小",        // 前面一樣時字少的在前
            "王小明",
            "王龘",        // 龘 48 畫，還是排在查不到筆畫的字前面
            "王\uE000",
            "林大",        // 8 畫
            "張三",        // 11 畫
            "黃一",        // 12 畫
            "歐陽娜娜",    // 複姓 15 + 12 = 27 畫
            "張簡美",      // 複姓 11 + 18 = 29 畫，不跟張姓排在一起
            "John",        // 姓查不到筆畫的排最後，彼此比碼位
            "\uE000先生");
    }

    @Test
    void ignoresLayoutSpacesAndLeavesIdenticalNamesToTheCaller() {
        assertThat(StrokeOrder.NAMES.compare("林　妙", "林妙")).isZero();
        assertThat(StrokeOrder.NAMES.compare("林 妙", "林妙")).isZero();
        assertThat(StrokeOrder.NAMES.compare(null, "林妙")).isPositive();
    }
}
