package dev.capnolithyl.mikan.launcher;

public final class HouseArtworkProfileTest {
    private static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
    private static void close(float actual,float expected){check(Math.abs(actual-expected)<.0001f,"mapping: "+actual+" != "+expected);}
    public static void main(String[] args){
        check(HouseArtworkProfile.isTall(841,1870),"generated extension");
        check(HouseArtworkProfile.isTall(921,2048),"resized import");
        check(!HouseArtworkProfile.isTall(864,1536),"original");
        check(!HouseArtworkProfile.isTall(0,0),"invalid");
        close(HouseArtworkProfile.y(0,false),0f);
        close(HouseArtworkProfile.y(1536,false),1f);
        close(HouseArtworkProfile.y(153,true),343f/1920f);
        close(HouseArtworkProfile.y(655,true),845f/1920f);
        close(HouseArtworkProfile.y(1000,true),1185f/1920f);
        close(HouseArtworkProfile.y(1381,true),1561f/1920f);
        float last=-1;
        for(int i=0;i<=1536;i++){float next=HouseArtworkProfile.y(i,true);check(next>last&&next<1,"monotonic interior");last=next;}
        System.out.println("HouseArtworkProfileTest passed");
    }
}
