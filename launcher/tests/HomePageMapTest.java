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
        HomePageMap removed=HomePageMap.resolve(m.without(1),4);
        check(removed.cell(0)==17&&removed.cell(1)==12&&removed.cell(2)==11);
        HomePageMap repaired=HomePageMap.resolve("12,12,999,bad",25);
        Set<Integer> seen=new HashSet<>();for(int i=0;i<25;i++)check(seen.add(repaired.cell(i)));
        check(HomePageMap.checked("12,13").equals("12,13"));
        for(String bad:Arrays.asList("12,12","-1","25","abc","12,")){try{HomePageMap.checked(bad);throw new AssertionError("Accepted "+bad);}catch(IllegalArgumentException expected){}}
        check(HomePageMap.axis(100,20,8)==1&&HomePageMap.axis(10,100,8)==2&&HomePageMap.axis(50,50,8)==0);
        check(HomePageMap.verticalAllowed(-100,true,true,false)&&HomePageMap.verticalAllowed(100,true,false,true));
        check(!HomePageMap.verticalAllowed(-100,true,false,true)&&!HomePageMap.verticalAllowed(100,true,true,false)&&!HomePageMap.verticalAllowed(100,false,false,false));
        System.out.println("HomePageMap tests passed");
    }
}
