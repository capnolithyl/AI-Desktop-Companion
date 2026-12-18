package dev.capnolithyl.mikan.launcher;
import java.util.Arrays;
public final class CinemaRulesTest {
    private static void check(boolean yes){if(!yes)throw new AssertionError();}
    public static void main(String[] args){
        String base="https://nas.example.com/jellyfin";
        check(CinemaRules.base(" HTTPS://NAS.EXAMPLE.COM/jellyfin/ ").equals(base));
        check(CinemaRules.base("https://nas.example.com:8920").equals("https://nas.example.com:8920"));
        for(String bad:Arrays.asList("http://nas.example.com:8096","https://a@nas.example.com","https://nas.example.com/?token=x","https://nas.example.com/#web","https://nas.example.com/web/index.html","https://nas.example.com/../api","https://nas.example.com:99999","file:///tmp"))check(CinemaRules.base(bad).isEmpty());
        String id="a0b1c2d3e4f567890abcdef012345678",server="12345678-1234-1234-1234-123456789abc";
        check(CinemaRules.id(id)&&CinemaRules.id(server)&&!CinemaRules.id("../secret"));
        check(CinemaRules.token(id)&&!CinemaRules.token("abc\r\ninjected"));
        check(CinemaRules.details(base,id,server).equals(base+"/web/index.html#!/details?id="+id+"&serverId="+server));
        check(CinemaRules.details(base,"../abc","").equals(base+"/web/index.html"));
        check(CinemaRules.details("http://nas.example.com",id,server).isEmpty());
        check(CinemaRules.percent(50,100,0)==50&&CinemaRules.percent(200,100,0)==100&&CinemaRules.percent(0,0,Double.NaN)==0);
        check(CinemaRules.minutesLeft(600000000L,1800000000L)==2&&CinemaRules.minutesLeft(1,0)==-1&&CinemaRules.minutesLeft(100,50)==0);
        check(CinemaRules.page(9,12)==3&&CinemaRules.page(1,0)==0&&CinemaRules.page(-1,5)==0);
        check(CinemaRules.fresh(1,600001)&&!CinemaRules.fresh(1,600002)&&!CinemaRules.fresh(10,9));
        check(CinemaRules.clean("A\nB\tC").equals("A B C"));
        System.out.println("CinemaRules tests passed");
    }
}
