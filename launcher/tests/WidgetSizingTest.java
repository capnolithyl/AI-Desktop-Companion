package dev.capnolithyl.mikan.launcher;

public final class WidgetSizingTest {
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args){
        check(WidgetSizing.PAGE_ROWS==8);
        for(int viewport:new int[]{360,503,640,681,1200}){
            check(WidgetSizing.edge(8,viewport)==viewport);
            check(WidgetSizing.edge(16,viewport)==viewport*2);
            check(WidgetSizing.height(0,8,viewport)==viewport);
            int sum=0;
            for(int row=0;row<80;row++){
                int height=WidgetSizing.height(row,1,viewport);
                check(height>=viewport/8&&height<=(viewport+7)/8);
                sum+=height;
            }
            check(sum==WidgetSizing.edge(80,viewport));
            check(WidgetSizing.height(1,3,viewport)+WidgetSizing.height(4,5,viewport)==viewport);
        }
        check(WidgetSizing.fittingLines(160,85,15,8)==5);
        check(WidgetSizing.fittingLines(160,100,20,8)==3);
        check(WidgetSizing.fittingLines(110,100,20,8)==1);
        check(WidgetSizing.fittingLines(300,60,15,8)==8);
        check(WidgetSizing.workTier(400,160,1)==0);
        check(WidgetSizing.workTier(400,220,1)==1);
        check(WidgetSizing.workTier(400,320,1)==2);
        check(WidgetSizing.workTier(400,500,1)==3);
        check(WidgetSizing.workTier(400,320,1.5f)<2);
        check(WidgetSizing.workPortrait(400,320,2)>WidgetSizing.workPortrait(400,160,0));
        check(WidgetSizing.workPortrait(400,500,3)>WidgetSizing.workPortrait(400,320,2));
        check(WidgetSizing.workPortrait(250,500,3)<=250/3);
        check(WidgetSizing.agendaRows(100,new int[]{45,50,60},10)==2);
        check(WidgetSizing.agendaRows(99,new int[]{100,20},10)==0);
        check(WidgetSizing.agendaRows(155,new int[]{45,50,60},10)==3);
        check(WidgetSizing.agendaRows(500,new int[]{45,50,60},2)==2);
        check(WidgetSizing.agendaRows(-1,new int[]{45},10)==0);
        check(WidgetSizing.adaptive("widget:chatGptPage"));
        check(!WidgetSizing.adaptive("widget:tasksPage"));
        System.out.println("Fixed widget geometry tests passed");
    }
}
