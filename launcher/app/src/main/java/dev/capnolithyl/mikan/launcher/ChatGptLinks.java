package dev.capnolithyl.mikan.launcher;

import java.net.URI;

/** Only authenticated first-party project/conversation URLs; never shared links or arbitrary intents. */
final class ChatGptLinks {
    static final String HOME="https://chatgpt.com/";
    static String canonical(String input){
        try{
            URI u=new URI(input.trim());
            if(!"https".equalsIgnoreCase(u.getScheme())||!"chatgpt.com".equalsIgnoreCase(u.getHost())||u.getRawUserInfo()!=null||u.getPort()!=-1)return "";
            String path=u.getRawPath();
            if(path==null)return "";
            if(path.endsWith("/"))path=path.substring(0,path.length()-1);
            if(!path.matches("/c/[A-Za-z0-9_-]{1,128}|/g/g-p-[A-Za-z0-9_-]{1,200}/project|/g/g-[A-Za-z0-9_-]{1,200}/c/[A-Za-z0-9_-]{1,128}"))return "";
            return "https://chatgpt.com"+path;
        }catch(Exception e){return "";}
    }
    static boolean project(String url){return url.endsWith("/project");}
    static String label(String text){String s=text==null?"":text.trim().replaceAll("[\\p{Cntrl}]+"," ");return s.length()>180?s.substring(0,180):s;}
}
