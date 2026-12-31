# Equipment Placement Planner

Where can a cleaning crew park carts and bins so a robot can still reach the toilets and sinks? This planner checks routes in a simulated restroom, suggests equipment moves, and prints a guide with measured parking zones.

## Run locally

With Python 3 installed, double-click **Open Dashboard.command** on macOS or run this from the project folder.

```sh
python3 dashboard.py --open
```

The planner opens at [127.0.0.1:4177](http://127.0.0.1:4177/). Press Ctrl+C in the terminal to stop the server.

## Try it

1. Open **Crowded aisle** and select a fixture to preview the route.
2. Choose **Show parking zones** and replay the route with the equipment moved.
3. Open **Crew guide** for a printable plan, or choose **New room** to draw your own layout.

Custom rooms are stored in the current browser. The model checks a 46 × 75 cm robot footprint with 3 cm of clearance. Custom room searches are time-limited, so another placement may work better. Verify clearances and routes on site before marking the floor.
