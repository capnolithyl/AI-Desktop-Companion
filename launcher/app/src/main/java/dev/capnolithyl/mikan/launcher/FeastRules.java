package dev.capnolithyl.mikan.launcher;

import java.net.URI;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;

/** Pure kitchen widget policy and formatting, shared with JVM tests. */
final class FeastRules {
    private FeastRules(){}
    static final String[] TABS={"plan","groceries","coffee","baby"};
    static String origin(String input){
        try{
            URI u=new URI(input.trim());
            if(!"https".equalsIgnoreCase(u.getScheme())||u.getHost()==null||u.getUserInfo()!=null||u.getRawQuery()!=null||u.getRawFragment()!=null||u.getPort()!=-1&&u.getPort()!=443)return "";
            if(u.getRawPath()!=null&&!u.getRawPath().isEmpty()&&!u.getRawPath().equals("/"))return "";
            return "https://"+u.getHost().toLowerCase(Locale.ROOT);
        }catch(Exception e){return "";}
    }
    static LocalDate monday(LocalDate date){return date.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));}
    static boolean validId(String id){return id!=null&&id.matches("[A-Za-z0-9_-]{1,50}");}
    static boolean validSession(String id){return id!=null&&id.matches("[A-Za-z0-9,-]{16,256}");}
    static int age(Iterable<String> tags){int months=0;for(String t:tags){String s=t.trim().toLowerCase(Locale.ROOT);for(int n:new int[]{6,9,12,24})if(s.equals(n+"m+"))months=Math.max(months,n);}return months;}
    static boolean ageMatches(int minimum,int filter){return filter==0||minimum>0&&minimum<=filter;}
    static String ageLabel(int months){return months==0?"Age not set":months==24?"2 years+":months+"+ months";}
    static int clampPage(int page,int size,int perPage){return Math.max(0,Math.min(page,Math.max(0,(size-1)/Math.max(1,perPage))));}
    static boolean fresh(long received,long now){return received>0&&now>=received&&now-received<=10*60*1000L;}
    static String cleanName(String value){String s=value==null?"":value.replaceAll("[\\p{Cntrl}\\s]+"," ").trim();return s.length()>250?s.substring(0,250):s;}
    static String shortName(String name){return name.length()>65?name.substring(0,62)+"…":name;}
    static String link(String origin,String tab,String recipe,boolean create){
        if(!origin.equals(origin(origin))||origin.isEmpty()||!Arrays.asList("plan","groceries","recipes","coffee","baby").contains(tab))return "";
        return origin+"/"+(create?"?new=1":validId(recipe)?"?recipe="+recipe:"")+"#"+tab;
    }
}
