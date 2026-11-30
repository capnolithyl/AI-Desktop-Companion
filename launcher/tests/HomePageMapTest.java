package dev.capnolithyl.mikan.launcher;
import java.util.*;
public final class HomePageMapTest {
    private static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args){
        HomePageMap m=HomePageMap.resolve("",5);
        check(m.cell(0)==12&&m.neighbor(0,1,0)==1&&m.neighbor(0,0,1)==2&&m.neighbor(0,-1,0)==3&&m.neighbor(0,0,-1)==4);
        check(m.neighbor(1,1,0)==-1&&m.neighbor(0,1,1)==-1);
        check(m.move(1,14)&&m.neighbor(0,1,0)==1);
        check(m.move(0,17)&&m.cell(2)==12&&m.cell(0)==17);
        check(!m.move(0,25)&&!m.move(0,17));
        check(HomePageMap.resolve(m.encode(),5).encode().equals(m.encode()));
        check(HomePageMap.resolve(m.encode(),6).cell(0)==17);
        HomePageMap added=HomePageMap.resolve("12,13,17,11,7",5);
        check(!added.append(12)&&!added.append(-1)&&!added.append(25));
        check(added.append(14)&&added.count()==6&&added.at(14)==5&&added.cell(0)==12&&added.cell(4)==7);
        check(HomePageMap.resolve(added.encode(),6).encode().equals(added.encode()));
        for(int cell=0;cell<HomePageMap.CAPACITY;cell++)if(added.at(cell)<0)check(added.append(cell));
        check(added.count()==25&&!added.append(0));
        byte[] mini=m.miniature(0);
        check(mini.length==25&&mini[17]==2&&mini[12]==1&&mini[14]==1&&mini[13]==0);
        byte[] movedHighlight=m.miniature(2);
        check(movedHighlight[12]==2&&movedHighlight[17]==1);
        byte[] sparseMini=HomePageMap.resolve("0,4,24",3).miniature(2);
        check(sparseMini[0]==1&&sparseMini[4]==1&&sparseMini[24]==2&&sparseMini[12]==0);
        byte[] single=HomePageMap.resolve("",1).miniature(0);
        check(single[12]==2&&single[13]==0);
        byte[] full=added.miniature(5);int occupied=0,highlighted=0;
        for(byte state:full){if(state!=0)occupied++;if(state==2)highlighted++;}
        check(occupied==25&&highlighted==1);
        HomePageMap removed=HomePageMap.resolve(m.without(1),4);
        check(removed.cell(0)==17&&removed.cell(1)==12&&removed.cell(2)==11);
        HomePageMap repaired=HomePageMap.resolve("12,12,999,bad",25);
        Set<Integer> seen=new HashSet<>();for(int i=0;i<25;i++)check(seen.add(repaired.cell(i)));
        check(HomePageMap.checked("12,13").equals("12,13"));
        for(String bad:Arrays.asList("12,12","-1","25","abc","12,")){try{HomePageMap.checked(bad);throw new AssertionError("Accepted "+bad);}catch(IllegalArgumentException expected){}}
        check(HomePageMap.axis(100,20,8)==1&&HomePageMap.axis(10,100,8)==2&&HomePageMap.axis(50,50,8)==0);
        check(HomePageMap.verticalAllowed(-100,true,true,false)&&HomePageMap.verticalAllowed(100,true,false,true));
        check(!HomePageMap.verticalAllowed(-100,true,false,true)&&!HomePageMap.verticalAllowed(100,true,true,false)&&!HomePageMap.verticalAllowed(100,false,false,false));
        // A scrollable widget owns vertical gestures in BOTH directions, even
        // at an edge and on the bottom/top row of a wrapping spatial map.
        for(boolean up:new boolean[]{false,true})for(boolean down:new boolean[]{false,true}){
            check(!HomePageMap.verticalAllowed(100,true,up,down,true));
            check(!HomePageMap.verticalAllowed(-100,true,up,down,true));
        }
        check(HomePageMap.verticalAllowed(100,true,false,false,false));
        check(HomePageMap.verticalAllowed(-100,true,false,false,false));
        HomePageMap loop=HomePageMap.resolve("12,13,17,11,7",5);
        check(loop.neighbor(1,1,0,true)==3&&loop.neighbor(3,-1,0,true)==1);
        check(loop.neighbor(2,0,1,true)==4&&loop.neighbor(4,0,-1,true)==2);
        check(loop.neighbor(1,0,1,true)==-1&&loop.neighbor(1,1,0,false)==-1);
        HomePageMap sparse=HomePageMap.resolve("0,4,20",3);
        check(sparse.neighbor(1,1,0,true)==0&&sparse.neighbor(0,-1,0,true)==1);
        check(sparse.neighbor(2,0,1,true)==0&&sparse.neighbor(0,0,-1,true)==2);
        check(HomePageMap.resolve("",1).neighbor(0,1,0,true)==-1);
        check(HomePageMap.linearNeighbor(3,4,1,true)==0&&HomePageMap.linearNeighbor(0,4,-1,true)==3);
        check(HomePageMap.linearNeighbor(3,4,1,false)==-1&&HomePageMap.linearNeighbor(0,1,1,true)==-1);
        // Every occupied axis is cyclic and reversible, even with gaps.
        for(int page=0;page<loop.count();page++)for(int[] dir:new int[][]{{1,0},{-1,0},{0,1},{0,-1}}){
            int next=loop.neighbor(page,dir[0],dir[1],true);
            if(next>=0)check(next!=page&&loop.neighbor(next,-dir[0],-dir[1],true)==page);
        }
        HomePageMap.Names names=HomePageMap.Names.parse("");
        check(names.label(0).equals("Page 1"));
        HomePageMap.Names nav=HomePageMap.Names.parse("");
        nav.set(0,"Home");nav.set(1,"Meal Planner");nav.set(2,"Cinema");
        check(nav.navigationLabel(0,3).equals("Home · 1/3"));
        check(nav.navigationWidth(3,String::length)=="Meal Planner · 2/3".length());
        nav.set(1,"Work");check(nav.navigationWidth(3,String::length)=="Cinema · 3/3".length());
        check(nav.navigationWidth(12,String::length)=="Page 12 · 12/12".length());
        check(nav.navigationWidth(3,s->s.length()*1.25)==(int)Math.ceil("Cinema · 3/3".length()*1.25));
        names.set(0,"  Home  ");names.set(2,"Cinema: films");names.set(4,"Beholder");
        check(HomePageMap.Names.checked(names.encode()).label(2).equals("Cinema: films"));
        names.swap(0,2);check(names.label(0).equals("Cinema: films")&&names.label(2).equals("Home"));
        names.remove(1);check(names.label(1).equals("Home")&&names.label(3).equals("Beholder"));
        names.set(0,"");check(names.label(0).equals("Page 1"));
        for(String bad:Arrays.asList("0:a\n0:b","-1:a","1000:a","0:","0:hello\rworld","0:1234567890123456789012345")){
            try{HomePageMap.Names.checked(bad);throw new AssertionError("Accepted "+bad);}catch(IllegalArgumentException expected){}
        }
        check(HomePageMap.Names.parse("bad").label(0).equals("Page 1"));
        System.out.println("HomePageMap tests passed");
    }
}
