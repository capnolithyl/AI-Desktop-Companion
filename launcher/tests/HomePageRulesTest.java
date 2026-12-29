package dev.capnolithyl.mikan.launcher;

public final class HomePageRulesTest {
    private static void check(boolean b){if(!b)throw new AssertionError();}
    public static void main(String[] args){
        check(HomePageRules.entranceUp(5,-100,70));
        check(!HomePageRules.entranceUp(5,-40,70));
        check(!HomePageRules.entranceUp(5,100,70));
        check(!HomePageRules.entranceUp(90,-90,70));
        check(HomePageRules.horizontal(50,8,10));
        check(!HomePageRules.horizontal(8,50,10));
        check(!HomePageRules.horizontal(11,1,10));
        check(!HomePageRules.horizontal(40,35,10));
        check(HomePageRules.targetDirection(-100,400,48)==1);
        check(HomePageRules.targetDirection(100,400,48)==-1);
        check(HomePageRules.targetDirection(40,400,48)==0);
        check(HomePageRules.targetDirection(45,100,48)==0);
        check(Math.abs(HomePageRules.dragOffset(-1000,400,true)+96f)<.01f);
        check(Math.abs(HomePageRules.dragOffset(1000,400,false)-36f)<.01f);
        check(HomePageRules.dragOffset(50,400,true)>HomePageRules.dragOffset(50,400,false));
        check(HomePageRules.cubeProgress(-96,400,1)==.24f);
        check(HomePageRules.cubeProgress(96,400,-1)==.24f);
        check(HomePageRules.cubeProgress(96,400,1)==0);
        check(HomePageRules.cubeProgress(100,0,1)==0);
        check(HomePageRules.cubeAngle(0,1,false,true)==90);
        check(HomePageRules.cubeAngle(1,1,false,false)==-90);
        check(HomePageRules.cubeAngle(.5f,-1,false,true)==-45);
        check(HomePageRules.cubeAngle(.5f,1,true,true)==-45);
        check(HomePageRules.cubeAngle(.5f,-1,true,false)==-45);
        for(int direction:new int[]{-1,1})for(float progress:new float[]{0,.24f,.5f,1}){
            float outgoing=HomePageRules.cubeOffset(progress,400,direction,false);
            float incoming=HomePageRules.cubeOffset(progress,400,direction,true);
            check(Math.abs(incoming-outgoing-direction*400)<.01f);
        }
        System.out.println("HomePageRules tests passed");
    }
}
