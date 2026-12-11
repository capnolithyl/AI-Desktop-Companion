package dev.capnolithyl.mikan.launcher;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.net.URI;
import java.util.*;

/** Device-local project tasks. Legacy four-column task records remain readable. */
final class LocalTasks {
    static final int LIMIT=300, TITLE_LIMIT=200, FOLDER_LIMIT=100, NOTE_LIMIT=600, LINK_LIMIT=1000;
    static final int NORMAL=2;
    static final class Task {
        final String id,title,folder,note,link;
        final LocalDate due;
        final boolean done;
        final int priority;
        Task(String id,String title,LocalDate due,boolean done){this(id,title,due,done,"",NORMAL,"","");}
        Task(String id,String title,LocalDate due,boolean done,String folder,int priority,String note,String link){
            this.id=id;this.title=title;this.due=due;this.done=done;this.folder=folder;this.priority=priority;this.note=note;this.link=link;
        }
        Task with(boolean done,String folder){return new Task(id,title,due,done,folder,priority,note,link);}
    }
    private final LinkedHashMap<String,Task> tasks=new LinkedHashMap<>();
    private final LinkedHashSet<String> folders=new LinkedHashSet<>();
    private boolean seeded;
    int size(){return tasks.size();}
    int pending(){return pendingIn("");}
    int pendingIn(String folder){int n=0;for(Task t:tasks.values())if(!t.done&&in(t.folder,folder))n++;return n;}
    static boolean in(String path,String folder){return folder.isEmpty()||path.equals(folder)||path.startsWith(folder+"/");}
    Task get(String id){return tasks.get(id);}
    static String clean(String value){return value==null?"":value.trim();}
    static String parent(String path){int i=path.lastIndexOf('/');return i<0?"":path.substring(0,i);}
    static String leaf(String path){return path.substring(path.lastIndexOf('/')+1);}
    static boolean validFolder(String path){
        if(path==null||path.length()>240)return false;
        if(path.isEmpty())return true;
        String[] parts=path.split("/",-1);if(parts.length>6)return false;
        for(String part:parts)if(part.isEmpty()||part.length()>48||!part.equals(part.trim())||part.equals(".")||part.equals("..")||part.chars().anyMatch(Character::isISOControl))return false;
        return true;
    }
    boolean hasFolder(String path){return "".equals(path)||folders.contains(path);}
    List<String> folders(){List<String> list=new ArrayList<>(folders);list.sort(String.CASE_INSENSITIVE_ORDER);return list;}
    List<String> children(String path){List<String> list=new ArrayList<>();for(String f:folders())if(parent(f).equals(path))list.add(f);return list;}
    boolean addFolder(String path){
        if(!validFolder(path)||path.isEmpty())return false;
        if(folders.contains(path))return true;
        if(folders.size()>=FOLDER_LIMIT||!hasFolder(parent(path)))return false;
        folders.add(path);return true;
    }
    boolean renameFolder(String path,String name){
        name=clean(name);String base=parent(path),next=base.isEmpty()?name:base+"/"+name;
        if(!folders.contains(path)||name.contains("/")||name.isEmpty()||!validFolder(next))return false;
        if(next.equals(path))return true;
        if(folders.contains(next))return false;
        LinkedHashSet<String> renamed=new LinkedHashSet<>();
        for(String f:folders){String newPath=in(f,path)?next+f.substring(path.length()):f;if(!validFolder(newPath)||!renamed.add(newPath))return false;}
        for(Task t:new ArrayList<>(tasks.values()))if(in(t.folder,path))tasks.put(t.id,t.with(t.done,next+t.folder.substring(path.length())));
        folders.clear();folders.addAll(renamed);return true;
    }
    boolean removeFolder(String path){
        if(!folders.contains(path)||!children(path).isEmpty())return false;
        for(Task t:tasks.values())if(t.folder.equals(path))return false;
        return folders.remove(path);
    }
    static boolean validLink(String value){
        if(value.isEmpty())return true;
        if(value.length()>LINK_LIMIT||value.chars().anyMatch(Character::isISOControl))return false;
        try{URI uri=new URI(value);return ("https".equalsIgnoreCase(uri.getScheme())||"http".equalsIgnoreCase(uri.getScheme()))&&uri.getHost()!=null&&uri.getUserInfo()==null;}catch(Exception ignored){return false;}
    }
    boolean put(String id,String title,LocalDate due){
        Task old=get(id);return put(id,title,due,old==null?"":old.folder,old==null?NORMAL:old.priority,old==null?"":old.note,old==null?"":old.link);
    }
    boolean put(String id,String title,LocalDate due,String folder,int priority,String note,String link){
        title=clean(title);note=clean(note);link=clean(link);
        if(title.isEmpty()||title.length()>TITLE_LIMIT||!hasFolder(folder)||priority<0||priority>3||note.length()>NOTE_LIMIT||!validLink(link))return false;
        Task old=id==null?null:tasks.get(id);
        if(id!=null&&old==null||old==null&&size()>=LIMIT)return false;
        String key=old==null?UUID.randomUUID().toString():old.id;
        tasks.put(key,new Task(key,title,due,old!=null&&old.done,folder,priority,note,link));return true;
    }
    void toggle(String id){Task t=get(id);if(t!=null)tasks.put(id,t.with(!t.done,t.folder));}
    void remove(String id){tasks.remove(id);}
    List<Task> ordered(){
        List<Task> list=new ArrayList<>(tasks.values());
        list.sort(Comparator.comparing((Task t)->t.done).thenComparingInt(t->t.priority).thenComparing(t->t.due,Comparator.nullsLast(Comparator.naturalOrder())));
        return list;
    }
    List<Task> directOpen(String folder){
        List<Task> result=new ArrayList<>();for(Task task:ordered())if(!task.done&&task.folder.equals(folder))result.add(task);
        return result;
    }
    static int pageCount(int count,int size){return Math.max(1,(Math.max(0,count)+Math.max(1,size)-1)/Math.max(1,size));}
    static int clampPage(int page,int pages){return Math.max(0,Math.min(page,Math.max(1,pages)-1));}
    static int urgency(Task t,LocalDate today){
        if(t.done||t.due==null)return 0;
        return t.due.isBefore(today)?2:t.due.equals(today)?1:0;
    }
    private static String enc(String s){return Base64.getEncoder().encodeToString(s.getBytes(StandardCharsets.UTF_8));}
    private static String dec(String s){return new String(Base64.getDecoder().decode(s),StandardCharsets.UTF_8);}
    String encode(){
        StringBuilder out=new StringBuilder();
        if(seeded)out.append("seed:1\n");
        for(String f:folders)out.append("folder\t").append(enc(f)).append('\n');
        for(Task t:tasks.values()){
            out.append(t.id).append('\t').append(t.done?"1":"0").append('\t').append(t.due==null?"":t.due).append('\t')
               .append(enc(t.title)).append('\t').append(enc(t.folder)).append('\t').append(t.priority).append('\t').append(enc(t.note)).append('\t').append(enc(t.link)).append('\n');
        }
        return out.toString();
    }
    static LocalTasks parse(String raw){
        LocalTasks result=new LocalTasks();
        if(raw==null||raw.length()>3000000)return result;
        String[] lines=raw.split("\n");
        // Parents are encoded before children, including after a rename.
        for(String line:lines){
            try{if(line.equals("seed:1"))result.seeded=true;else if(line.startsWith("folder\t"))result.addFolder(dec(line.substring(7)));}catch(RuntimeException ignored){}
        }
        for(String line:lines){
            if(result.size()>=LIMIT)break;
            try{
                String[] f=line.split("\t",-1);
                if((f.length!=4&&f.length!=8)||!UUID.fromString(f[0]).toString().equals(f[0])||(!f[1].equals("0")&&!f[1].equals("1"))||result.tasks.containsKey(f[0]))continue;
                LocalDate due=f[2].isEmpty()?null:LocalDate.parse(f[2]);String title=clean(dec(f[3]));
                String folder=f.length==8?dec(f[4]):"",note=f.length==8?dec(f[6]):"",link=f.length==8?dec(f[7]):"";
                int priority=f.length==8?Integer.parseInt(f[5]):NORMAL;
                if(title.isEmpty()||title.length()>TITLE_LIMIT||!result.hasFolder(folder)||priority<0||priority>3||note.length()>NOTE_LIMIT||!validLink(link))continue;
                result.tasks.put(f[0],new Task(f[0],title,due,f[1].equals("1"),folder,priority,note,link));
            }catch(RuntimeException ignored){}
        }
        return result;
    }

    /** One-time starter pack. Never recreates deleted tasks after first successful import. */
    boolean seedMikan(){
        if(seeded)return false;
        if(folders.contains("Mikan")){seeded=true;return true;}
        String[][] rows={
            {"Beholder","0","Finish Hindsight migration and recall","crqdt3YR"},
            {"Beholder","0","Build automated memory auditor","4cjEB9xk"},
            {"Beholder","0","Review and correct existing memories","4cjEB9xk"},
            {"Beholder","0","Stabilize inference, extraction and retries","ZChbjxzI"},
            {"Beholder","1","Full database backup and recovery","omvjeG0L"},
            {"Beholder","1","Cross-device push notifications","mwG7OZIx"},
            {"Beholder","1","NAS vision and image attachments","dQtXnvc6"},
            {"Beholder","1","NAS text-to-speech","dQtXnvc6"},
            {"Beholder","1","Develop Mikan's character and personal canon","5kmHAbRB"},
            {"Beholder","2","Improve Notion contextual recall","N6GxkJoj"},
            {"Beholder","2","Scheduled knowledge synchronization","dQtXnvc6"},
            {"Pocket Mikan","0","Remember device authorization securely","tEND0r1m"},
            {"Pocket Mikan","1","Verify diagnostic exports and app resume","UJRhG2GD"},
            {"Pocket Mikan","1","Native push notifications","mwG7OZIx"},
            {"Pocket Mikan","2","Camera and image uploads","dQtXnvc6"},
            {"Pocket Mikan","2","Voice input and playback","dQtXnvc6"},
            {"Pocket Mikan","2","Mobile wardrobe and layout polish","hVmGCnox"},
            {"Launcher","1","Validate project task manager on phone","CkkuAZSP"},
            {"Launcher","2","Verify quick contacts and Dream Mode","VEk6xVz6"},
            {"Launcher","2","Verify home and offline performance","VEk6xVz6"},
            {"Launcher","3","Animated Dream Mode polish","VEk6xVz6"},
            {"Launcher","3","AI daily briefing and Mikan notifications","VEk6xVz6"},
            {"Linux OS","1","Inspect disks, EFI, backups and recovery","N8y0EYAc"},
            {"Linux OS","1","Choose distribution and desktop","puefQaWE"},
            {"Linux OS","1","Reliable dual boot without timeout","9J7zRrpi"},
            {"Linux OS","1","Replace Bazzite; verify Windows and Cubase","3CiazkRE"},
            {"Linux OS","1","Install Vivaldi and development tools","ZjTVgKUI"},
            {"Linux OS","1","Set up Discord, Spotify, email and calendar","CSZZLLli"},
            {"Linux OS","1","Development and DiscoverMass desktops","20gRti1z"},
            {"Linux OS","2","Apply theme and connect Beholder","yG8AofR1"},
            {"Linux OS","2","Benchmark hardware and idle overhead","Bib3c22u"},
            {"Linux OS","3","Save reproducible setup scripts","oSiSL5Tj"},
            {"Desktop Mikan","1","Connect Windows client to Beholder","dQtXnvc6"},
            {"Desktop Mikan","1","Shared chats, memory and settings","dQtXnvc6"},
            {"Desktop Mikan","2","Verify startup and installer fixes","CzO0Vtmv"},
            {"Desktop Mikan","2","Validate layouts and Control Center","nFE7WtWh"},
            {"Desktop Mikan","3","Iki expressions, lip-sync and idle resources","RZIFYht7"},
            {"Desktop Mikan","3","Microphone and speech-to-text","E7SjT4wk"},
            {"Windows Theme","3","Remaining desktop, device and PDF icons","36PZsNMC"},
            {"Windows Theme","3","Spotify and editor window polish","36PZsNMC"},
            {"Future Assistant","2","Research LifeOS architecture","BO5UdoNh"},
            {"Future Assistant","2","Reusable agent skills","pG8pRUM9"},
            {"Future Assistant","2","Durable scheduled tasks and reminders","BO5UdoNh"},
            {"Future Assistant","2","Website uptime alerts","1tJKOGzI"},
            {"Future Assistant","2","Email and calendar assistant","ogGMpJHZ"},
            {"Future Assistant","3","Spotify and music-aware assistant","0vWwda2e"},
            {"Future Assistant","3","Music and audio understanding","Qnrc5ts5"},
            {"Future Assistant","3","GitHub and Trello integration","ul80dE4E"},
            {"Future Assistant","3","DiscoverMass support mode","Q1yeoBpI"},
            {"Future Assistant","3","Filesystem and NAS awareness","7TPgrbX0"},
            {"Future Assistant","3","Google Nest doorbell reactions","EqLrYyou"},
            {"Future Assistant","3","Offline documentation library","9y9gjCkY"},
            {"Future Assistant","3","Proactive conversations","BO5UdoNh"}
        };
        Set<String> groups=new LinkedHashSet<>();for(String[] r:rows)groups.add(r[0]);
        if(size()+rows.length>LIMIT||folders.size()+groups.size()+1>FOLDER_LIMIT)return false;
        addFolder("Mikan");
        for(String group:groups)addFolder("Mikan/"+group);
        for(String[] r:rows)put(null,r[2],null,"Mikan/"+r[0],Integer.parseInt(r[1]),"","https://trello.com/c/"+r[3]);
        seeded=true;return true;
    }
}
