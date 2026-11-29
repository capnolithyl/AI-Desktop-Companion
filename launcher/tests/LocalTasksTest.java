package dev.capnolithyl.mikan.launcher;
import java.time.LocalDate;
import java.util.*;
public final class LocalTasksTest {
    private static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args){
        LocalDate today=LocalDate.of(2026,11,25);
        LocalTasks tasks=new LocalTasks();
        check(!tasks.put(null," ",null));
        check(tasks.put(null,"Undated",null));
        check(tasks.put(null,"Today",today));
        check(tasks.put(null,"Yesterday 🐾\ttext\nmore",today.minusDays(1)));
        check(tasks.pending()==3);
        List<LocalTasks.Task> sorted=tasks.ordered();String id=sorted.get(0).id;
        check(LocalTasks.urgency(sorted.get(0),today)==2);
        check(LocalTasks.urgency(sorted.get(1),today)==1);
        check(sorted.get(2).due==null);
        tasks.toggle(id);check(tasks.pending()==2&&tasks.ordered().get(2).done);
        tasks=LocalTasks.parse(tasks.encode());check(tasks.get(id).done&&tasks.get(id).title.contains("\ttext\n"));
        check(tasks.put(id,"Edited",today.plusDays(1))&&tasks.get(id).done);
        tasks.toggle(id);check(LocalTasks.urgency(tasks.get(id),today)==0);
        tasks.remove(id);check(tasks.size()==2);
        check(LocalTasks.parse("garbage\n"+tasks.encode()).size()==2);
        check(!tasks.put("missing","No",null));
        for(int i=tasks.size();i<LocalTasks.LIMIT;i++)check(tasks.put(null,"Task "+i,null));
        check(!tasks.put(null,"Overflow",null)&&LocalTasks.parse(tasks.encode()).size()==LocalTasks.LIMIT);
        // Legacy tasks survive a new-version load and retain completion/date.
        String oldId="11111111-1111-4111-8111-111111111111";
        LocalTasks project=LocalTasks.parse(oldId+"\t1\t2026-11-25\tTGVnYWN5");
        check(project.size()==1&&project.get(oldId).done&&project.get(oldId).title.equals("Legacy"));
        check(project.get(oldId).priority==LocalTasks.NORMAL&&project.get(oldId).folder.isEmpty());
        check(project.seedMikan());
        int seededCount=project.size();
        check(seededCount>40&&project.hasFolder("Mikan/Beholder")&&project.children("Mikan").size()==7);
        check(project.pendingIn("Mikan")>40&&project.pendingIn("Mikan/Beholder")>0);
        check(project.ordered().get(0).priority==0);
        check(!project.seedMikan());
        check(project.addFolder("Work")&&project.addFolder("Work/Website")&&project.addFolder("Work/Website/QA"));
        check(!project.addFolder("Missing/Child")&&!project.addFolder("Work//Bad"));
        check(project.put(null,"Ship site",today,"Work/Website/QA",1,"Check mobile\nand desktop","https://example.com/project"));
        LocalTasks.Task work=project.ordered().stream().filter(t->t.title.equals("Ship site")).findFirst().orElseThrow();
        check(!project.put(work.id,"Bad",null,"Work",1,"","javascript:alert(1)"));
        check(!LocalTasks.validLink("https://user:password@example.com/"));
        check(!project.removeFolder("Work")&&!project.removeFolder("Work/Website/QA"));
        check(project.renameFolder("Work/Website","Client site"));
        check(project.get(work.id).folder.equals("Work/Client site/QA"));
        project.toggle(work.id);
        project=LocalTasks.parse(project.encode());
        check(project.size()==seededCount+1&&project.get(work.id).done&&project.get(work.id).note.equals("Check mobile\nand desktop"));
        check(project.get(work.id).link.equals("https://example.com/project")&&project.get(work.id).priority==1);
        check(project.hasFolder("Work/Client site/QA")&&!project.hasFolder("Work/Website"));
        check(project.get(oldId).done&&project.get(oldId).due.equals(today));
        check(!project.seedMikan());
        project.remove(work.id);check(project.removeFolder("Work/Client site/QA"));
        String seedId=project.ordered().get(0).id;project.remove(seedId);
        project=LocalTasks.parse(project.encode());check(!project.seedMikan()&&project.get(seedId)==null);
        // Home navigation uses direct folder membership, never descendant leakage.
        check(project.directOpen("").isEmpty()); // existing root task is completed
        check(project.directOpen("Mikan").isEmpty()&&project.pendingIn("Mikan")>0);
        check(!project.directOpen("Mikan/Beholder").isEmpty());
        check(project.directOpen("Mikan/Beholder").stream().allMatch(t->t.folder.equals("Mikan/Beholder")&&!t.done));
        check(LocalTasks.pageCount(0,3)==1&&LocalTasks.pageCount(11,3)==4);
        check(LocalTasks.pageCount(3,2)==2&&LocalTasks.clampPage(3,3)==2);
        check(LocalTasks.clampPage(-1,1)==0&&LocalTasks.clampPage(2,1)==0);
        System.out.println("LocalTasks tests passed");
    }
}
