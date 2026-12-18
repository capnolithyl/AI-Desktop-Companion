package dev.capnolithyl.mikan.launcher;
import java.net.URI;
import java.util.Locale;

/** Pure URL, playback progress and privacy rules for the optional Jellyfin client. */
final class CinemaRules {
    private CinemaRules(){}
    static String base(String input){
        try{
            URI u=new URI(input.trim());String path=u.getRawPath();
            if(!"https".equalsIgnoreCase(u.getScheme())||u.getHost()==null||u.getUserInfo()!=null||u.getRawQuery()!=null||u.getRawFragment()!=null||u.getPort()==0||u.getPort()>65535)return "";
            if(path==null)path="";
            if(!path.matches("(/[A-Za-z0-9_-]+)*/?"))return "";
            if(path.endsWith("/"))path=path.substring(0,path.length()-1);
            if(path.endsWith("/web"))return "";
            return "https://"+u.getRawAuthority().toLowerCase(Locale.ROOT)+path;
        }catch(Exception e){return "";}
    }
    static boolean id(String s){return s!=null&&s.matches("[A-Fa-f0-9]{32}|[A-Fa-f0-9]{8}(-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}");}
    static boolean token(String s){return s!=null&&s.matches("[A-Za-z0-9_-]{16,256}");}
    static String details(String base,String id,String server){if(!base.equals(base(base))||base.isEmpty())return "";return base+"/web/index.html"+(id(id)?"#!/details?id="+id+(id(server)?"&serverId="+server:""):"");}
    static int percent(long position,long runtime,double reported){
        double p=runtime>0&&position>0?100.0*position/runtime:reported;
        return Double.isFinite(p)?(int)Math.round(Math.max(0,Math.min(100,p))):0;
    }
    static long minutesLeft(long position,long runtime){return runtime<=0?-1:(long)Math.ceil(Math.max(0,runtime-Math.max(0,position))/600000000.0);}
    static int page(int page,int count){return Math.max(0,Math.min(page,Math.max(0,(count-1)/3)));}
    static String clean(String s){if(s==null)return "";s=s.replaceAll("[\\p{Cntrl}\\s]+"," ").trim();return s.length()>250?s.substring(0,250):s;}
    static boolean fresh(long at,long now){return at>0&&now>=at&&now-at<=600000;}
}
