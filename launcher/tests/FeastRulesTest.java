package dev.capnolithyl.mikan.launcher;
import java.time.LocalDate;
import java.util.Arrays;
public final class FeastRulesTest {
    private static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args){
        check(FeastRules.origin(" HTTPS://Cookbook.Example.com/ ").equals("https://cookbook.example.com"));
        for(String s:Arrays.asList("http://example.com","https://user@example.com","https://example.com/api","https://example.com/?secret=1","https://example.com/#fragment","https://example.com:1234","file:///test"))check(FeastRules.origin(s).isEmpty());
        check(FeastRules.origin("https://example.com:443").equals("https://example.com"));
        check(FeastRules.validSession("1234567890abcdefgh")&&!FeastRules.validSession("abc\r\ninjected"));
        check(FeastRules.monday(LocalDate.of(2026,11,29)).equals(LocalDate.of(2026,11,23)));
        check(FeastRules.monday(LocalDate.of(2026,11,30)).equals(LocalDate.of(2026,11,30)));
        check(FeastRules.age(Arrays.asList("6m+","12M+","Breakfast"))==12);
        check(FeastRules.age(Arrays.asList("Unknown"))==0);
        check(FeastRules.ageMatches(6,9)&&!FeastRules.ageMatches(12,9)&&!FeastRules.ageMatches(0,9)&&FeastRules.ageMatches(0,0));
        check(FeastRules.clampPage(8,0,3)==0&&FeastRules.clampPage(8,10,4)==2);
        check(FeastRules.fresh(1,600001)&&!FeastRules.fresh(1,600002)&&!FeastRules.fresh(1000,999));
        check(FeastRules.cleanName("Coffee\nwith\tmilk").equals("Coffee with milk"));
        check(FeastRules.link("https://example.com","coffee",null,true).equals("https://example.com/?new=1#coffee"));
        check(FeastRules.link("https://example.com","baby","abc-1",false).equals("https://example.com/?recipe=abc-1#baby"));
        check(FeastRules.link("https://example.com","plan","../test",false).equals("https://example.com/#plan"));
        check(FeastRules.link("http://example.com","coffee",null,false).isEmpty());
        check(FeastRules.link("https://example.com","evil",null,false).isEmpty());
        System.out.println("FeastRules tests passed");
    }
}
