package dev.capnolithyl.mikan.launcher;
import java.time.LocalDate;
import java.util.Random;

/** Offline dialogue, separated from scheduling and UI. */
final class WorkReminderLines {
    private static final String[][] START={
        {"Good morning! Time to clock in.","Coffee ready? Paylocity first!","Tiny paw tap: clock in, please.","Let's get the workday started!","The keyboard awaits. Clock in first.","Morning! One little punch before the big adventure.","Work mode loading. Clock in!","Fresh day, fresh coffee. Don't forget Paylocity.","Your tiny orange coworker reports for duty.","Ready when you are! Clock in first."},
        {"You made it! Time to clock out.","Clock out, then put those paws up.","Work is done. Go enjoy your evening!","Don't forget Paylocity before family chaos resumes.","Close the laptop after you clock out, okay?","You've earned a break. Clock out first.","The evening is yours! Remember your punch.","One final click and you're free.","Clock out! The little ones await.","Time to reclaim your cozy corner."}
    };
    private static final String[][][] DAYS={
        {{"Monday again? Who authorized this? Clock in!","New week, same coffee. Time to clock in.","Monday boss battle! Punch in first."},{"Monday defeated! Clock out.","One workday down. Time to clock out.","Monday survived. Claim your evening!"}},
        {{"Tuesday! Let's get those paws moving. Clock in!","Coffee and a Tuesday clock-in, please."},{"Tuesday defeated! Clock out.","Tuesday is done. Don't forget your punch!"}},
        {{"Happy hump day! Clock in and conquer the middle of the week.","Wednesday already! Paylocity first.","Halfway to Friday. Let's clock in!"},{"Hump day complete! Time to clock out.","The weekend is getting closer. Clock out!","Wednesday conquered. Your evening awaits."}},
        {{"Thursday! One more sleep till Friday. Clock in.","Friday Eve has arrived. Don't forget Paylocity."},{"Thursday done! Clock out, please.","Almost Friday! Time to punch out."}},
        {{"Friday! The final boss awaits. Clock in!","Friday paws reporting for duty. Punch in!","One more day! Paylocity first."},{"Friday freedom! Clock out!","WEEKEND UNLOCKED! If you're off tomorrow, enjoy it. Clock out!","It's Friday! Time for the weekend if you're off. Punch out!"}},
        {{"Saturday shift? Let's clock in and get it done.","Saturday coffee and Paylocity, please."},{"Saturday shift complete! Clock out.","Time to enjoy the rest of Saturday. Punch out!"}},
        {{"Sunday shift? Clock in, then let's take it gently.","Sunday workday! Don't forget Paylocity."},{"Sunday shift done! Clock out.","Time to reclaim your Sunday. Clock out!"}}
    };
    private static final String[][] REPEAT={
        {"Friendly paw tap: did you clock in yet?","Psst. Paylocity is still waiting.","A tiny reminder from your tiny coworker: clock in!","I promise this will only take a moment. Clock in.","I haven't heard your clock-in confirmation yet.","Just checking: did you punch in?","One more nudge. Your workday deserves an accurate start.","Remember to tell me when you've clocked in.","The coffee can wait one tiny second. Paylocity!","Human. Clock in, please.","Your friendly orange reminder is still here.","I'm guarding the clock-in button until you confirm."},
        {"Friendly paw tap: did you clock out yet?","Psst. Did Paylocity get its final punch?","Don't let family chaos steal your clock-out!","Just checking. Your evening is waiting.","I haven't heard your clock-out confirmation yet.","One little punch and you can go.","Your workday deserves an accurate ending.","I'm beginning to suspect you've forgotten something.","Human. Paylocity. Please.","I'm not going to forget on your behalf.","The tiny payroll patrol is still on duty.","Clock out, then tell me so I can go nap."}
    };
    static final String[] DONE={"Yay! My duties are complete. ♡","A successful paw mission!","All noted. You did it!","Excellent. One less thing to remember.","Tiny victory dance!","Purrfect. Reminder dismissed."};
    static final String[] SKIPPED={"Day off? Excellent. Back to napping.","No alarm today. Enjoy the quiet!","Understood. Paws off the alarm button.","A little peace and quiet, coming right up.","Noted! No more reminders for that shift today."};
    private static String[] holiday(MikanHoliday h,int k){
        if(h==null)return new String[0];
        String s=k==0?"Clock in":"Clock out";
        switch(h){
            case HALLOWEEN:return new String[]{"Boo! "+s+" before the ghosts get you!","The scariest thing today is a forgotten punch. "+s+"!"};
            case THANKSGIVING:return new String[]{"Working on Thanksgiving? You deserve extra pie. "+s+"!","Turkey time eventually! "+s+" first, please."};
            case CHRISTMAS:case CHRISTMAS_EVE:return new String[]{"Even Santa's elves have to punch in and out. "+s+"!","Cozy lights and cocoa await. "+s+" first, please."};
            case NEW_YEAR:case NEW_YEARS_EVE:return new String[]{"A little New Year's paw tap: "+s+"!","Fresh calendar, same tiny reminder. "+s+"!"};
            case LABOR_DAY:return new String[]{"Working on Labor Day? A little extra appreciation for you. "+s+"!","Holiday shift? Remember to "+s.toLowerCase(java.util.Locale.ROOT)+"."};
            case GOOD_FRIDAY:case MEMORIAL_DAY:case VETERANS_DAY:return new String[]{h.text+" Remember to "+s.toLowerCase(java.util.Locale.ROOT)+".","A gentle holiday reminder: "+s.toLowerCase(java.util.Locale.ROOT)+"."};
            default:return new String[]{h.text+" "+s+", please!","A little festive reminder: "+s.toLowerCase(java.util.Locale.ROOT)+"!"};
        }
    }
    static String choose(LocalDate date,int kind,int attempt,String previous,boolean festive){
        String[] options;
        if(attempt>0)options=REPEAT[kind];
        else {
            String[] day=DAYS[date.getDayOfWeek().getValue()-1][kind];
            String[] holiday=festive?holiday(MikanHoliday.on(date),kind):new String[0];
            options=holiday.length>0?holiday:new Random().nextInt(4)==0?START[kind]:day;
        }
        return pick(options,previous);
    }
    static String pick(String[] options,String previous){
        int n=new Random().nextInt(options.length);
        if(options.length>1&&options[n].equals(previous))n=(n+1)%options.length;
        return options[n];
    }
    static MikanExpression expression(int attempt){return attempt==0?MikanExpression.EXCITED:attempt==1?MikanExpression.CONCERNED:attempt==2?MikanExpression.POUTY:MikanExpression.SMUG;}
}
