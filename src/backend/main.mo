import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import Char "mo:core/Char";
import Time "mo:core/Time";
import Principal "mo:core/Principal";
import Array "mo:core/Array";
import Iter "mo:core/Iter";
import Runtime "mo:core/Runtime";

// Community gospel-presentation goal counter.
// Anyone can submit a pledge. The public only sees the totals; names and
// partners can be read only by the canister's controllers.
persistent actor GospelCounter {

  public type Pledge = {
    id : Nat;
    name : Text;
    partners : [Text];
    goal : Nat; // gospel presentations planned for `year`
    year : Nat;
    createdAt : Int; // nanoseconds since epoch
  };

  public type Stats = {
    year : Nat;
    total : Nat; // sum of all goals for `year`
    participants : Nat;
    lastUpdated : Int;
  };

  public type SubmitResult = { #ok : Nat; #err : Text };

  // Limits that keep junk data out of the total.
  transient let MAX_NAME = 80;
  transient let MAX_PARTNERS = 5;
  transient let MAX_GOAL = 10_000;

  var targetYear : Nat = 2027;
  var nextId : Nat = 0;
  var lastUpdated : Int = 0;
  let pledges = Map.empty<Nat, Pledge>();

  func clean(t : Text) : Text = t.trim(#predicate(Char.isWhitespace));

  func requireController(caller : Principal) {
    if (not caller.isController()) Runtime.trap("Only controllers can do this");
  };

  // ---------- Public ----------

  public func submitPledge(name : Text, partners : [Text], goal : Nat) : async SubmitResult {
    let n = clean(name);
    if (n.size() == 0) return #err("Please enter your name.");
    if (n.size() > MAX_NAME) return #err("Name is too long.");

    let ps = partners.map(clean).filter(func p = p.size() > 0);
    if (ps.size() == 0) return #err("Please enter at least one accountability partner.");
    if (ps.size() > MAX_PARTNERS) return #err("Please list at most " # MAX_PARTNERS.toText() # " partners.");
    for (p in ps.values()) {
      if (p.size() > MAX_NAME) return #err("A partner name is too long.");
    };

    if (goal == 0) return #err("Your goal must be at least 1.");
    if (goal > MAX_GOAL) return #err("Goals are capped at " # MAX_GOAL.toText() # ".");

    let id = nextId;
    nextId += 1;
    let now = Time.now();
    pledges.add(Nat.compare, id, { id; name = n; partners = ps; goal; year = targetYear; createdAt = now });
    lastUpdated := now;
    #ok(id);
  };

  public query func getStats() : async Stats {
    var total = 0;
    var participants = 0;
    for (p in pledges.values()) {
      if (p.year == targetYear) {
        total += p.goal;
        participants += 1;
      };
    };
    { year = targetYear; total; participants; lastUpdated };
  };

  // ---------- Admin (controllers only) ----------

  public shared query ({ caller }) func listPledges() : async [Pledge] {
    requireController(caller);
    pledges.values().toArray();
  };

  public shared ({ caller }) func removePledge(id : Nat) : async Bool {
    requireController(caller);
    let removed = pledges.delete(Nat.compare, id);
    if (removed) lastUpdated := Time.now();
    removed;
  };

  public shared ({ caller }) func setTargetYear(year : Nat) : async () {
    requireController(caller);
    targetYear := year;
    lastUpdated := Time.now();
  };
};
