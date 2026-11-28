import Map "mo:core/Map";
import Array "mo:core/Array";
import Iter "mo:core/Iter";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import Char "mo:core/Char";
import Time "mo:core/Time";
import Principal "mo:core/Principal";
import Runtime "mo:core/Runtime";

// Community gospel-presentation goal counter.
// Anyone can submit a pledge. The public only sees the totals; names and
// partners can be read and edited only by the admin (and the canister's controllers).
// The first non-anonymous caller of `claimAdmin` becomes the single admin.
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
  public type UpdateResult = { #ok; #err : Text };
  public type WhoAmI = { principal : Principal; isAdmin : Bool; adminClaimed : Bool };

  // Limits that keep junk data out of the total.
  transient let MAX_NAME = 80;
  transient let MAX_PARTNERS = 5;
  transient let MAX_GOAL = 10_000;
  transient let MAX_GOAL_ADMIN = 1_000_000; // admins may enter group totals

  var targetYear : Nat = 2027;
  var nextId : Nat = 0;
  var lastUpdated : Int = 0;
  let pledges = Map.empty<Nat, Pledge>();
  // The one principal (an Internet Identity login) allowed to view and edit pledges.
  var admin : ?Principal = null;

  func clean(t : Text) : Text = t.trim(#predicate(Char.isWhitespace));

  func isAdmin(p : Principal) : Bool = p.isController() or admin == ?p;

  func requireController(caller : Principal) {
    if (not caller.isController()) Runtime.trap("Only controllers can do this");
  };

  func requireAdmin(caller : Principal) {
    if (not isAdmin(caller)) Runtime.trap("Only admins can do this");
  };

  type Valid = { #ok : (Text, [Text]); #err : Text };

  // Admin entries (paper cards, group totals) may omit partners and have larger goals.
  func validate(name : Text, partners : [Text], goal : Nat, byAdmin : Bool) : Valid {
    let n = clean(name);
    if (n.size() == 0) return #err("Please enter your name.");
    if (n.size() > MAX_NAME) return #err("Name is too long.");

    let ps = partners.map(clean).filter(func p = p.size() > 0);
    if (ps.size() == 0 and not byAdmin) return #err("Please enter at least one accountability partner.");
    if (ps.size() > MAX_PARTNERS) return #err("Please list at most " # MAX_PARTNERS.toText() # " partners.");
    for (p in ps.values()) {
      if (p.size() > MAX_NAME) return #err("A partner name is too long.");
    };

    if (goal == 0) return #err("Your goal must be at least 1.");
    let cap = if byAdmin MAX_GOAL_ADMIN else MAX_GOAL;
    if (goal > cap) return #err("Goals are capped at " # cap.toText() # ".");
    #ok(n, ps);
  };

  // ---------- Public ----------

  func addPledge(name : Text, partners : [Text], goal : Nat, byAdmin : Bool) : SubmitResult {
    switch (validate(name, partners, goal, byAdmin)) {
      case (#err e) #err(e);
      case (#ok(n, ps)) {
        let id = nextId;
        nextId += 1;
        let now = Time.now();
        pledges.add(Nat.compare, id, { id; name = n; partners = ps; goal; year = targetYear; createdAt = now });
        lastUpdated := now;
        #ok(id);
      };
    };
  };

  public func submitPledge(name : Text, partners : [Text], goal : Nat) : async SubmitResult {
    addPledge(name, partners, goal, false);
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

  public shared query ({ caller }) func whoami() : async WhoAmI {
    { principal = caller; isAdmin = isAdmin(caller); adminClaimed = admin != null };
  };

  // ---------- Admin ----------

  public shared query ({ caller }) func listPledges() : async [Pledge] {
    requireAdmin(caller);
    pledges.values().toArray();
  };

  // Add a pledge on someone's behalf (e.g. from a paper card) or a group total.
  public shared ({ caller }) func adminAddPledge(name : Text, partners : [Text], goal : Nat) : async SubmitResult {
    requireAdmin(caller);
    addPledge(name, partners, goal, true);
  };

  public shared ({ caller }) func updatePledge(id : Nat, name : Text, partners : [Text], goal : Nat) : async UpdateResult {
    requireAdmin(caller);
    switch (pledges.get(Nat.compare, id)) {
      case null #err("No pledge with id " # id.toText() # ".");
      case (?old) {
        switch (validate(name, partners, goal, true)) {
          case (#err e) #err(e);
          case (#ok(n, ps)) {
            pledges.add(Nat.compare, id, { old with name = n; partners = ps; goal });
            lastUpdated := Time.now();
            #ok;
          };
        };
      };
    };
  };

  public shared ({ caller }) func removePledge(id : Nat) : async Bool {
    requireAdmin(caller);
    let removed = pledges.delete(Nat.compare, id);
    if (removed) lastUpdated := Time.now();
    removed;
  };

  public shared ({ caller }) func setTargetYear(year : Nat) : async () {
    requireAdmin(caller);
    targetYear := year;
    lastUpdated := Time.now();
  };

  // ---------- Admin management ----------

  // The first signed-in caller becomes the admin; afterwards this always fails.
  public shared ({ caller }) func claimAdmin() : async UpdateResult {
    if (caller.isAnonymous()) return #err("Please sign in first.");
    switch (admin) {
      case (?a) if (a == caller) #ok else #err("An admin has already been set.");
      case null { admin := ?caller; #ok };
    };
  };

  // Controllers can clear the admin so the next sign-in can claim it again.
  public shared ({ caller }) func resetAdmin() : async () {
    requireController(caller);
    admin := null;
  };

  public shared query ({ caller }) func getAdmin() : async ?Principal {
    requireAdmin(caller);
    admin;
  };
};
